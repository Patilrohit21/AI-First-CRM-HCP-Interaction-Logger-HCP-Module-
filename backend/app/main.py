from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from datetime import datetime

from .database import engine, Base, get_db
from .models import HCP, Material, Sample, Interaction, InteractionSample, FollowUpAction
from .schemas import (
    HCP as HCPSchema,
    Material as MaterialSchema,
    Sample as SampleSchema,
    Interaction as InteractionSchema,
    InteractionCreate,
    InteractionPatch,
    ChatRequest,
    ChatResponse
)
from .agent import agent_graph

# Create database tables
Base.metadata.create_all(bind=engine)

app = FastAPI(title="AI-First CRM - HCP Module API")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For local Vite dev server
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Startup Seeding
@app.on_event("startup")
def seed_database():
    db = Session(bind=engine)
    try:
        # Check if HCPs exist
        if db.query(HCP).count() == 0:
            hcps = [
                HCP(name="Dr. Anita Sharma", specialty="Cardiologist", email="anita.sharma@cardio.com", hospital="Apex Heart Institute"),
                HCP(name="Dr. John Smith", specialty="Oncologist", email="john.smith@oncology.net", hospital="City Cancer Center"),
                HCP(name="Dr. Jane Doe", specialty="Endocrinologist", email="jane.doe@endocare.org", hospital="Metro Diabetes Clinic"),
                HCP(name="Dr. Vikram Patel", specialty="Neurologist", email="vikram.patel@neuro.com", hospital="National Brain Center"),
            ]
            db.bulk_save_objects(hcps)
            db.commit()
            print("Seeded HCPs")

        # Check if Materials exist
        if db.query(Material).count() == 0:
            materials = [
                Material(name="Product A Phase III Efficacy Brochure", type="Brochure", url="https://example.com/materials/prod_a_efficacy.pdf"),
                Material(name="Product B Dosage Guidelines", type="PDF", url="https://example.com/materials/prod_b_dosage.pdf"),
                Material(name="Cardiology Advisory Board Invite", type="Invitation", url="https://example.com/materials/board_invite.pdf"),
                Material(name="Product A Side Effects Profile Slides", type="Slides", url="https://example.com/materials/prod_a_side_effects.pdf"),
            ]
            db.bulk_save_objects(materials)
            db.commit()
            print("Seeded Materials")

        # Check if Samples exist
        if db.query(Sample).count() == 0:
            samples = [
                Sample(name="Product A 10mg Starter Kit"),
                Sample(name="Product B 20mg Weekly Pack"),
                Sample(name="Product A 5mg Pediatric Dose"),
            ]
            db.bulk_save_objects(samples)
            db.commit()
            print("Seeded Samples")
    except Exception as e:
        db.rollback()
        print(f"Error seeding database: {e}")
    finally:
        db.close()


# --- API ENDPOINTS ---

# 1. HCP Search / Autocomplete
@app.get("/api/hcps", response_model=List[HCPSchema])
def get_hcps(search: Optional[str] = Query(None), db: Session = Depends(get_db)):
    query = db.query(HCP)
    if search:
        query = query.filter(HCP.name.ilike(f"%{search}%"))
    return query.limit(10).all()

# 2. Material Search / Autocomplete
@app.get("/api/materials", response_model=List[MaterialSchema])
def get_materials(search: Optional[str] = Query(None), db: Session = Depends(get_db)):
    query = db.query(Material)
    if search:
        query = query.filter(Material.name.ilike(f"%{search}%"))
    return query.limit(10).all()

# 3. Sample Search / Autocomplete
@app.get("/api/samples", response_model=List[SampleSchema])
def get_samples(search: Optional[str] = Query(None), db: Session = Depends(get_db)):
    query = db.query(Sample)
    if search:
        query = query.filter(Sample.name.ilike(f"%{search}%"))
    return query.limit(10).all()

# 4. Create Interaction (Structured Form Submit)
@app.post("/api/interactions", response_model=InteractionSchema)
def create_interaction(payload: InteractionCreate, db: Session = Depends(get_db)):
    try:
        # Check if HCP exists
        hcp = db.query(HCP).filter(HCP.id == payload.hcp_id).first()
        if not hcp:
            raise HTTPException(status_code=404, detail="HCP not found")

        # Fetch materials
        materials = db.query(Material).filter(Material.id.in_(payload.material_ids)).all()

        # Create record
        db_interaction = Interaction(
            hcp_id=payload.hcp_id,
            type=payload.type,
            datetime=payload.datetime,
            attendees=payload.attendees,
            topics=payload.topics,
            sentiment=payload.sentiment,
            outcomes=payload.outcomes,
            follow_up_actions=payload.follow_up_actions,
            materials=materials
        )
        db.add(db_interaction)
        db.flush()  # get db_interaction.id

        # Create samples relationships
        for sample_item in payload.samples:
            assoc = InteractionSample(
                interaction_id=db_interaction.id,
                sample_id=sample_item.sample_id,
                quantity=sample_item.quantity
            )
            db.add(assoc)

        db.commit()
        db.refresh(db_interaction)
        return db_interaction
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")

# 5. List Interactions
@app.get("/api/interactions", response_model=List[InteractionSchema])
def list_interactions(
    hcp_id: Optional[int] = Query(None),
    sentiment: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    query = db.query(Interaction)
    if hcp_id:
        query = query.filter(Interaction.hcp_id == hcp_id)
    if sentiment:
        query = query.filter(Interaction.sentiment == sentiment)
    return query.order_by(Interaction.datetime.desc()).all()

# 6. Get Interaction Detail
@app.get("/api/interactions/{id}", response_model=InteractionSchema)
def get_interaction(id: int, db: Session = Depends(get_db)):
    interaction = db.query(Interaction).filter(Interaction.id == id).first()
    if not interaction:
        raise HTTPException(status_code=404, detail="Interaction not found")
    return interaction

# 7. Structured Edit (PATCH)
@app.patch("/api/interactions/{id}", response_model=InteractionSchema)
def patch_interaction(id: int, payload: InteractionPatch, db: Session = Depends(get_db)):
    try:
        db_interaction = db.query(Interaction).filter(Interaction.id == id).first()
        if not db_interaction:
            raise HTTPException(status_code=404, detail="Interaction not found")

        # Update base fields
        update_data = payload.model_dump(exclude_unset=True)
        for key, value in update_data.items():
            if key not in ["material_ids", "samples"] and hasattr(db_interaction, key):
                setattr(db_interaction, key, value)

        # Update materials if provided
        if payload.material_ids is not None:
            materials = db.query(Material).filter(Material.id.in_(payload.material_ids)).all()
            db_interaction.materials = materials

        # Update samples if provided
        if payload.samples is not None:
            # Delete old samples
            db.query(InteractionSample).filter(InteractionSample.interaction_id == id).delete()
            # Add new samples
            for sample_item in payload.samples:
                assoc = InteractionSample(
                    interaction_id=id,
                    sample_id=sample_item.sample_id,
                    quantity=sample_item.quantity
                )
                db.add(assoc)

        db.commit()
        db.refresh(db_interaction)
        return db_interaction
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")

# 8. Agent Chat Endpoint
@app.post("/api/agent/chat", response_model=ChatResponse)
def agent_chat(payload: ChatRequest):
    # Prepare initial state for LangGraph
    # We load previous chat messages in a production app; here we treat each query in a session context.
    # To satisfy state persistent requirements, we feed the message into the state graph.
    from langchain_core.messages import HumanMessage
    
    # We can pass the consent flag via payload or look it up. Let's support it in ChatRequest.
    # Note: If client payload has voice_consent, we read it. Let's check schemas if it supports it.
    voice_consent = getattr(payload, "voice_consent", False)

    initial_state = {
        "messages": [HumanMessage(content=payload.message)],
        "session_id": payload.session_id,
        "current_intent": "general",
        "structured_update": None,
        "suggestions": [],
        "interaction_id": None,
        "error": None,
        "reply": None,
        "voice_consent": voice_consent
    }

    try:
        final_state = agent_graph.invoke(initial_state)
        
        return ChatResponse(
            reply=final_state.get("reply", "I'm sorry, I couldn't process that request."),
            structured_update=final_state.get("structured_update"),
            suggestions=final_state.get("suggestions")
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Agent Graph Execution Error: {str(e)}")
