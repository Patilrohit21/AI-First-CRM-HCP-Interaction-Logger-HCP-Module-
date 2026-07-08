import os
import json
import difflib
from typing import TypedDict, Annotated, Sequence, List, Dict, Any, Optional
import operator
from datetime import datetime

from langchain_groq import ChatGroq
from langchain_core.messages import BaseMessage, HumanMessage, AIMessage
from langgraph.graph import StateGraph, END

from .database import SessionLocal
from .models import HCP, Material, Sample, Interaction, InteractionSample, FollowUpAction

# Define AgentState
class AgentState(TypedDict):
    messages: Annotated[Sequence[BaseMessage], operator.add]
    session_id: str
    current_intent: str  # log, edit, history, sentiment, summarize, general
    structured_update: Optional[Dict[str, Any]]
    suggestions: Optional[List[str]]
    interaction_id: Optional[int]
    error: Optional[str]
    reply: Optional[str]
    voice_consent: Optional[bool]

# Initialize LLMs
def get_llm(model_name: str = "llama-3.1-8b-instant"):
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        # Fallback dummy for initialization during testing if no key is set yet
        api_key = "dummy_key"
    return ChatGroq(
        groq_api_key=api_key,
        model_name=model_name,
        temperature=0.1
    )

# Helper to fuzzy match HCP name
def fuzzy_match_hcp(db, query_name: str) -> Optional[HCP]:
    hcps = db.query(HCP).all()
    if not hcps:
        return None
    names = [hcp.name for hcp in hcps]
    matches = difflib.get_close_matches(query_name, names, n=1, cutoff=0.5)
    if matches:
        return db.query(HCP).filter(HCP.name == matches[0]).first()
    return None

# Helper to fuzzy match Material name
def fuzzy_match_material(db, query_name: str) -> Optional[Material]:
    materials = db.query(Material).all()
    if not materials:
        return None
    names = [m.name for m in materials]
    matches = difflib.get_close_matches(query_name, names, n=1, cutoff=0.4)
    if matches:
        return db.query(Material).filter(Material.name == matches[0]).first()
    return None

# Helper to fuzzy match Sample name
def fuzzy_match_sample(db, query_name: str) -> Optional[Sample]:
    samples = db.query(Sample).all()
    if not samples:
        return None
    names = [s.name for s in samples]
    matches = difflib.get_close_matches(query_name, names, n=1, cutoff=0.4)
    if matches:
        return db.query(Sample).filter(Sample.name == matches[0]).first()
    return None


# --- NODES & TOOLS ---

# 1. Intent Router Node
def determine_intent(state: AgentState) -> Dict[str, Any]:
    last_message = state["messages"][-1].content
    
    prompt = f"""
    Analyze the user's message and classify its primary intent into exactly one of these categories:
    - "log": The user is describing a meeting, call, email, or conference interaction that they want to record, save, log, or submit.
    - "edit": The user is asking to modify, update, change, edit, or patch an existing interaction record. E.g., "change sentiment to positive", "update date of last meeting".
    - "history": The user is asking to retrieve, view, search, or query past interactions/history for an HCP. E.g., "what did we discuss with Dr. Sharma last time?", "show past interactions".
    - "sentiment": The user is explicitly asking to analyze the sentiment of a text snippet.
    - "summarize": The user is asking to summarize a voice note transcript or long text. E.g., "summarize this voice note: [text]".
    - "general": General conversation, greeting, questions, or clarification requests.

    Return a JSON object with a single key "intent" containing the category.
    Example response: {{"intent": "log"}}

    Message: "{last_message}"
    """
    
    llm = get_llm()
    try:
        response = llm.invoke([HumanMessage(content=prompt)], response_format={"type": "json_object"})
        data = json.loads(response.content)
        intent = data.get("intent", "general")
    except Exception as e:
        print(f"Error determining intent: {e}")
        intent = "general"
        
    return {"current_intent": intent}


# 2. Log Interaction Tool
def log_interaction_node(state: AgentState) -> Dict[str, Any]:
    last_message = state["messages"][-1].content
    db = SessionLocal()
    
    # Prompt Gemma-2-9b for strict structured JSON extraction
    prompt = f"""
    You are an AI extracting CRM data from a medical representative's meeting notes.
    Extract the following fields from the user's message as a JSON object:
    - hcp_name (str or null)
    - interaction_type (Meeting / Call / Email / Conference - default to "Meeting" if not specified)
    - date_time (ISO string format YYYY-MM-DDTHH:MM:SS or null, assume current year is 2026 if not specified)
    - attendees (list of strings representing other people present, e.g. nurses, other reps)
    - topics_discussed (str or null)
    - materials_shared (list of strings representing clinical documents, slide decks, or pamphlets shared)
    - samples_distributed (list of objects with keys: "name" (str), "quantity" (int))
    - sentiment (Positive / Neutral / Negative - default to "Neutral")
    - outcomes (str or null)
    - follow_up_actions (str or null)

    User message: "{last_message}"

    Respond ONLY with a JSON object.
    """
    
    llm = get_llm()
    try:
        response = llm.invoke([HumanMessage(content=prompt)], response_format={"type": "json_object"})
        extracted = json.loads(response.content)
        
        # Fuzzy match HCP
        hcp_query_name = extracted.get("hcp_name")
        hcp = None
        confidence_flags = {}
        
        if hcp_query_name:
            hcp = fuzzy_match_hcp(db, hcp_query_name)
            if not hcp:
                # Add flag that HCP wasn't found
                confidence_flags["hcp_name"] = "unmatched"
        else:
            confidence_flags["hcp_name"] = "missing"
            
        if not hcp:
            # Fallback/Default to first HCP or return error
            hcp = db.query(HCP).first()
            if not hcp:
                return {"error": "No HCPs available in database. Create an HCP first.", "reply": "I couldn't log the interaction because there are no HCPs in the database.", "structured_update": None}
            confidence_flags["hcp_name_assumed"] = hcp.name

        # Parse date_time
        dt_str = extracted.get("date_time")
        dt_val = datetime.utcnow()
        if dt_str:
            try:
                dt_val = datetime.fromisoformat(dt_str)
            except:
                pass

        # Perform fuzzy matching for materials and samples
        matched_materials = []
        for mat_name in extracted.get("materials_shared", []):
            mat = fuzzy_match_material(db, mat_name)
            if mat:
                matched_materials.append(mat)
            else:
                confidence_flags[f"material_{mat_name}"] = "unmatched"

        matched_samples = []
        for sample_item in extracted.get("samples_distributed", []):
            sample_name = sample_item.get("name")
            sample_qty = sample_item.get("quantity", 1)
            samp = fuzzy_match_sample(db, sample_name)
            if samp:
                matched_samples.append((samp, sample_qty))
            else:
                confidence_flags[f"sample_{sample_name}"] = "unmatched"

        # Construct interaction database record
        interaction = Interaction(
            hcp_id=hcp.id,
            type=extracted.get("interaction_type", "Meeting"),
            datetime=dt_val,
            attendees=extracted.get("attendees", []),
            topics=extracted.get("topics_discussed", ""),
            sentiment=extracted.get("sentiment", "Neutral"),
            outcomes=extracted.get("outcomes", ""),
            follow_up_actions=extracted.get("follow_up_actions", "")
        )
        
        # Link materials and samples
        interaction.materials = matched_materials
        db.add(interaction)
        db.flush() # Populate ID

        for samp, qty in matched_samples:
            assoc = InteractionSample(interaction_id=interaction.id, sample_id=samp.id, quantity=qty)
            db.add(assoc)

        db.commit()

        # Build response structured update for Redux Store
        structured_update = {
            "id": interaction.id,
            "hcp_id": hcp.id,
            "hcp_name": hcp.name,
            "type": interaction.type,
            "datetime": interaction.datetime.isoformat(),
            "attendees": interaction.attendees,
            "topics": interaction.topics,
            "sentiment": interaction.sentiment,
            "outcomes": interaction.outcomes,
            "follow_up_actions": interaction.follow_up_actions,
            "material_ids": [m.id for m in matched_materials],
            "samples": [{"sample_id": s.id, "name": s.name, "quantity": qty} for s, qty in matched_samples],
            "confidence_flags": confidence_flags
        }

        reply = f"Successfully logged the interaction with {hcp.name}. "
        if confidence_flags:
            reply += "Note: Some fields were matched using fallback/fuzzy matching: " + ", ".join([f"{k} ({v})" for k, v in confidence_flags.items()])

        return {
            "structured_update": structured_update,
            "interaction_id": interaction.id,
            "reply": reply,
            "error": None
        }

    except Exception as e:
        db.rollback()
        print(f"Error logging interaction: {e}")
        return {
            "error": str(e),
            "reply": f"Failed to log interaction due to error: {e}",
            "structured_update": None
        }
    finally:
        db.close()


# 3. Edit Interaction Tool
def edit_interaction_node(state: AgentState) -> Dict[str, Any]:
    last_message = state["messages"][-1].content
    db = SessionLocal()
    
    try:
        # 1. Find the last interaction to edit
        last_int = db.query(Interaction).order_by(Interaction.id.desc()).first()
        if not last_int:
            return {"reply": "There are no interaction logs in the database to edit.", "structured_update": None}

        # 2. Call LLM to produce a JSON PATCH reflecting the changes
        prompt = f"""
        You are an assistant editing an Interaction log record (ID: {last_int.id}).
        Current Record:
        - type: {last_int.type}
        - topics: {last_int.topics}
        - sentiment: {last_int.sentiment}
        - outcomes: {last_int.outcomes}
        - follow_up_actions: {last_int.follow_up_actions}

        User edit request: "{last_message}"

        Produce a JSON object containing ONLY the keys that need to change and their new values. Keep other values unchanged.
        Example response: {{"sentiment": "Positive", "follow_up_actions": "Send brochure"}}
        """
        llm = get_llm()
        response = llm.invoke([HumanMessage(content=prompt)], response_format={"type": "json_object"})
        patch_data = json.loads(response.content)

        # 3. Apply the changes
        changes = []
        for field, val in patch_data.items():
            if hasattr(last_int, field):
                old_val = getattr(last_int, field)
                setattr(last_int, field, val)
                changes.append(f"Changed {field} from '{old_val}' to '{val}'")

        db.commit()

        # Re-fetch with relationships
        hcp = last_int.hcp
        structured_update = {
            "id": last_int.id,
            "hcp_id": last_int.hcp_id,
            "hcp_name": hcp.name if hcp else "",
            "type": last_int.type,
            "datetime": last_int.datetime.isoformat(),
            "attendees": last_int.attendees,
            "topics": last_int.topics,
            "sentiment": last_int.sentiment,
            "outcomes": last_int.outcomes,
            "follow_up_actions": last_int.follow_up_actions,
            "material_ids": [m.id for m in last_int.materials],
            "samples": [{"sample_id": s.sample_id, "name": s.sample.name, "quantity": s.quantity} for s in last_int.samples_association]
        }

        reply = f"Updated interaction log (ID: {last_int.id}). Summary of changes:\n" + "\n".join(changes)
        return {
            "structured_update": structured_update,
            "reply": reply,
            "interaction_id": last_int.id,
            "error": None
        }

    except Exception as e:
        db.rollback()
        print(f"Error editing interaction: {e}")
        return {"reply": f"Failed to update interaction log: {e}", "structured_update": None}
    finally:
        db.close()


# 4. Get Interaction History Tool
def get_interaction_history_node(state: AgentState) -> Dict[str, Any]:
    last_message = state["messages"][-1].content
    db = SessionLocal()
    
    try:
        # Extract HCP name from query using LLM
        prompt = f"""
        Extract the name of the doctor / Healthcare Professional (HCP) from this query.
        Query: "{last_message}"
        Return a JSON object with key "hcp_name" containing the name.
        """
        llm = get_llm()
        res = llm.invoke([HumanMessage(content=prompt)], response_format={"type": "json_object"})
        data = json.loads(res.content)
        hcp_query = data.get("hcp_name")

        if not hcp_query:
            return {"reply": "I couldn't identify which HCP's history you want to search. Please specify their name.", "structured_update": None}

        # Fuzzy match
        hcp = fuzzy_match_hcp(db, hcp_query)
        if not hcp:
            return {"reply": f"I couldn't find any HCP in the database matching '{hcp_query}'.", "structured_update": None}

        # Fetch interactions
        interactions = db.query(Interaction).filter(Interaction.hcp_id == hcp.id).order_by(Interaction.datetime.desc()).all()
        
        if not interactions:
            return {"reply": f"No past interactions found for Dr. {hcp.name}.", "structured_update": None}

        # Format history
        history_lines = []
        for idx, inter in enumerate(interactions):
            history_lines.append(
                f"- **{inter.datetime.strftime('%Y-%m-%d')}** [{inter.type}] Sentiment: {inter.sentiment}\n"
                f"  *Topics:* {inter.topics or 'None'}\n"
                f"  *Outcomes:* {inter.outcomes or 'None'}\n"
                f"  *Follow-up:* {inter.follow_up_actions or 'None'}"
            )
            if idx >= 4: # Limit to last 5
                break

        reply = f"Here is the history for **Dr. {hcp.name}** ({hcp.specialty or 'General'} at {hcp.hospital or 'N/A'}):\n\n" + "\n".join(history_lines)
        return {"reply": reply, "structured_update": None}

    except Exception as e:
        print(f"Error in history: {e}")
        return {"reply": f"Error fetching history: {e}", "structured_update": None}
    finally:
        db.close()


# 5. Suggest Follow Up Actions Tool (Conditional Node)
def suggest_follow_up_actions_node(state: AgentState) -> Dict[str, Any]:
    int_id = state.get("interaction_id")
    if not int_id:
        return {"suggestions": []}

    db = SessionLocal()
    try:
        interaction = db.query(Interaction).filter(Interaction.id == int_id).first()
        if not interaction:
            return {"suggestions": []}

        # Use Llama-3.3-70b-versatile for complex reasoning/clinical next-steps
        prompt = f"""
        You are a clinical CRM assistant suggesting next best actions for a pharma representative.
        Based on this logged interaction, propose exactly 3 actionable, professional follow-up actions:
        - Doctor: Dr. {interaction.hcp.name} ({interaction.hcp.specialty})
        - Topics Discussed: {interaction.topics}
        - Sentiment: {interaction.sentiment}
        - Outcomes: {interaction.outcomes}
        - Current Follow-up Actions Text: {interaction.follow_up_actions}

        Example actions:
        - "Send Product X Phase III clinical trial PDF to Dr. {interaction.hcp.name} via email."
        - "Schedule a follow-up visit in 2 weeks to discuss safety profiles."
        - "Escalate question regarding dosage side effects to Medical Science Liaison (MSL)."
        - "Invite Dr. {interaction.hcp.name} to the upcoming Cardiology Advisory Board meeting."

        Return a JSON object containing a single key "suggestions" with a list of exactly 3 string suggestions.
        """
        
        llm = get_llm("llama-3.3-70b-versatile")
        response = llm.invoke([HumanMessage(content=prompt)], response_format={"type": "json_object"})
        data = json.loads(response.content)
        suggestions = data.get("suggestions", [])

        # Persist suggested follow-ups
        for sug in suggestions:
            act = FollowUpAction(interaction_id=int_id, suggestion_text=sug, status="Suggested")
            db.add(act)
        db.commit()

        # Update the reply to include suggestions
        original_reply = state.get("reply", "")
        new_reply = original_reply + "\n\n**AI Suggested Follow-ups:**\n" + "\n".join([f"- {s}" for s in suggestions])

        return {"suggestions": suggestions, "reply": new_reply}

    except Exception as e:
        print(f"Error generating suggestions: {e}")
        return {"suggestions": []}
    finally:
        db.close()


# 6. Analyze Sentiment Tool
def analyze_sentiment_node(state: AgentState) -> Dict[str, Any]:
    last_message = state["messages"][-1].content
    
    prompt = f"""
    Analyze the following clinical interaction summary text and classify the sentiment as exactly: "Positive", "Neutral", or "Negative".
    Also provide a short one-sentence rationale.

    Text: "{last_message}"

    Return a JSON object with keys "sentiment" and "rationale".
    """
    llm = get_llm()
    try:
        response = llm.invoke([HumanMessage(content=prompt)], response_format={"type": "json_object"})
        data = json.loads(response.content)
        sentiment = data.get("sentiment", "Neutral")
        rationale = data.get("rationale", "No rationale provided.")
        
        reply = f"Observed Sentiment: **{sentiment}**\n*Rationale:* {rationale}"
        return {
            "reply": reply,
            "structured_update": {"sentiment": sentiment}
        }
    except Exception as e:
        return {"reply": f"Failed to analyze sentiment: {e}", "structured_update": None}


# 7. Summarize Voice Note Tool
def summarize_voice_note_node(state: AgentState) -> Dict[str, Any]:
    last_message = state["messages"][-1].content
    consent = state.get("voice_consent", False)

    if not consent:
        return {
            "reply": "⚠️ Voice Note Summary Refused: Explicit consent toggle is off. Please check the consent checkbox first.",
            "structured_update": None
        }

    prompt = f"""
    You are summarizing a voice note transcript of a sales representative visiting an HCP.
    Produce a concise, professional summary of the topics discussed, capturing details like drug names, dosages, efficacy questions, or competitor mentions. Keep it under 3-4 bullet points.

    Transcript: "{last_message}"

    Return a JSON object with key "summary" containing the summarized text.
    """
    # Use Llama 3.3 70b for heavier reasoning
    llm = get_llm("llama-3.3-70b-versatile")
    try:
        response = llm.invoke([HumanMessage(content=prompt)], response_format={"type": "json_object"})
        data = json.loads(response.content)
        summary = data.get("summary", "")
        
        return {
            "reply": f"Voice Note Summarized:\n{summary}",
            "structured_update": {"topics": summary}
        }
    except Exception as e:
        return {"reply": f"Failed to summarize voice note: {e}", "structured_update": None}


# 8. General Response Node
def general_node(state: AgentState) -> Dict[str, Any]:
    last_message = state["messages"][-1].content
    prompt = f"""
    You are an AI assistant helping a Medical Representative log and manage interactions with HCPs.
    Respond politely, helpfully, and concisely to the user's message.
    Message: "{last_message}"
    """
    llm = get_llm()
    try:
        response = llm.invoke([HumanMessage(content=prompt)])
        return {"reply": response.content}
    except Exception as e:
        return {"reply": f"Hello! How can I help you log details today? Error: {e}"}


# 9. Final Respond Node
def respond_node(state: AgentState) -> Dict[str, Any]:
    # Returns the accumulated reply back to the chat history
    reply = state.get("reply", "Done.")
    return {"messages": [AIMessage(content=reply)]}


# --- CONDITIONALS & ROUTING ---

def route_to_tool(state: AgentState):
    intent = state.get("current_intent", "general")
    if intent in ["log", "edit", "history", "sentiment", "summarize"]:
        return intent
    return "general"

def route_after_log(state: AgentState):
    if state.get("error") is None and state.get("interaction_id") is not None:
        return "suggest"
    return "respond"


# --- BUILD STATE GRAPH ---

def build_graph():
    workflow = StateGraph(AgentState)

    # Add Nodes
    workflow.add_node("entry", determine_intent)
    workflow.add_node("log", log_interaction_node)
    workflow.add_node("edit", edit_interaction_node)
    workflow.add_node("history", get_interaction_history_node)
    workflow.add_node("sentiment", analyze_sentiment_node)
    workflow.add_node("summarize", summarize_voice_note_node)
    workflow.add_node("general", general_node)
    workflow.add_node("suggest", suggest_follow_up_actions_node)
    workflow.add_node("respond", respond_node)

    # Set Entry Point
    workflow.set_entry_point("entry")

    # Add Routing Logic from entry
    workflow.add_conditional_edges(
        "entry",
        route_to_tool,
        {
            "log": "log",
            "edit": "edit",
            "history": "history",
            "sentiment": "sentiment",
            "summarize": "summarize",
            "general": "general"
        }
    )

    # Log conditional to suggestions
    workflow.add_conditional_edges(
        "log",
        route_after_log,
        {
            "suggest": "suggest",
            "respond": "respond"
        }
    )

    # Connections to respond
    workflow.add_edge("edit", "respond")
    workflow.add_edge("history", "respond")
    workflow.add_edge("sentiment", "respond")
    workflow.add_edge("summarize", "respond")
    workflow.add_edge("general", "respond")
    workflow.add_edge("suggest", "respond")
    
    # Respond goes to END
    workflow.add_edge("respond", END)

    return workflow.compile()

# Instantiate compiled graph
agent_graph = build_graph()
