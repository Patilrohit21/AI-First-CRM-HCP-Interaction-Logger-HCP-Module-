# AI-First CRM — HCP Interaction Logger (HCP Module)

An AI-First CRM module designed for pharmaceutical field representatives (Medical Representatives) to quickly record and manage interactions (meetings, calls, emails, conferences) with Healthcare Professionals (HCPs). 

It features a dual-panel interface:
1. **Left Panel (Structured Form)**: Standard CRM form fields with searchable autocompletes, tag editors, and quantity selectors.
2. **Right Panel (AI Assistant Chat)**: A conversational LangGraph agent powered by Groq LLMs (`gemma2-9b-it` and `llama-3.3-70b-versatile`) that parses natural language notes to auto-fill the form, edits records, queries history, and suggests clinical follow-up actions.

---

## 🏗️ Architecture & Flow Diagram

### System Architecture
```
┌────────────────────────────────────────┐
│         Frontend (React + Redux)       │
│  ┌──────────────────┐  ┌────────────┐  │
│  │  Structured Form │  │ AI Chat UI │  │
│  └────────┬─────────┘  └─────┬──────┘  │
└───────────┼──────────────────┼─────────┘
            │ CRUD             │ Send Message
            ▼                  ▼
┌───────────┴──────────────────┴─────────┐
│            Backend (FastAPI)           │
│  ┌──────────────────┐  ┌────────────┐  │
│  │   API Routers    │  │ LangGraph  │  │
│  └────────┬─────────┘  └─────┬──────┘  │
└───────────┼──────────────────┼─────────┘
            │ Read/Write       │ Agent Exec
            ▼                  ▼
┌───────────┴─────────┐  ┌─────┴──────┐
│  Database (SQLite)  │  │  Groq API  │
└─────────────────────┘  └────────────┘
```

### LangGraph Workflow
```
[User Chat] ──> intent_router ──> Classified Intent?
                                        │
     ┌──────────────┬──────────────┬────┴─────────┬──────────────┐
     ▼              ▼              ▼              ▼              ▼
[log_node]     [edit_node]   [history_node]  [sentiment]   [summarize]
     │              │              │              │              │
Success?            │              │              │              │
  ├──► Yes ──► [suggest_actions]  │              │              │
  └──► No  ──►      │              │              │              │
     │              ▼              ▼              ▼              ▼
     └─────────► [respond_node] ◄────────────────────────────────┘
                         │
                         ▼
             [Return UI State & Reply]
```

---

## 🛠️ Tech Stack
* **Frontend**: React (Vite), Redux Toolkit, Vanilla CSS, Lucide Icons.
* **Backend**: FastAPI (Python 3.10+), Uvicorn, LangGraph, LangChain Groq.
* **Database**: SQLite (local default for zero-dependency run) or PostgreSQL via SQLAlchemy.
* **Orchestration**: LangGraph StateGraph.
* **LLMs**: `gemma2-9b-it` (fast structured extraction/sentiment), `llama-3.3-70b-versatile` (heavy summarization/reasoning).

---

## 🚀 Setup & Run Instructions

### Prerequisites
* Python 3.10+ installed on your system.
* Node.js (v18+) and npm installed on your system.
* A Groq API Key (get one at [Groq Console](https://console.groq.com/keys)).

### 1. Backend Setup
1. Open a terminal and navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Create and activate a virtual environment:
   ```bash
   # Windows PowerShell
   py -m venv .venv
   .venv\Scripts\Activate.ps1
   
   # macOS/Linux
   python3 -m venv .venv
   source .venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Copy the `.env.example` file to `.env`:
   ```bash
   copy .env.example .env
   ```
5. Open `.env` and fill in your `GROQ_API_KEY`:
   ```env
   GROQ_API_KEY=gsk_your_groq_api_key_here
   DATABASE_URL=sqlite:///./crm_hcp.db
   ```
6. Run database migrations to set up the tables:
   ```bash
   alembic upgrade head
   ```
7. Start the FastAPI server:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
   *Note: On startup, the database is auto-seeded with sample HCPs, clinical materials, and drug samples.*

### 2. Frontend Setup
1. Open a new terminal and navigate to the frontend directory:
   ```bash
   cd frontend
   ```
2. Install npm dependencies:
   ```bash
   npm install
   ```
3. Start the Vite development server:
   ```bash
   npm run dev
   ```
4. Open your browser to the local URL (typically `http://localhost:5173`).

---

## 🤖 LangGraph Agent Tools & Operations

The agent is implemented as a single `StateGraph` in `backend/app/agent.py`. It uses a custom `AgentState` to pass chat logs, intent, extracted form values, suggested follow-ups, and text replies.

Here is how each of the **6 tools** works:

1. **`log_interaction`**
   * **Trigger**: Triggers when the user types a description of a visit (e.g. *"Met Dr Jane Doe today, discussed Product A"*).
   * **Operation**: Uses `gemma2-9b-it` in JSON mode to extract structured entities (HCP name, type, date, attendees, topics, materials, samples, sentiment, outcomes, follow-ups). It fuzzy-matches extracted text names against the database (using `difflib.get_close_matches`) to link correct foreign IDs, commits the record to the database, and returns a JSON payload containing the database state to sync the frontend form.

2. **`edit_interaction`**
   * **Trigger**: Triggers on instructions to change records (e.g. *"change sentiment of last meeting to Positive"*).
   * **Operation**: Fetches the last logged interaction from the database, sends the edit instruction + current record fields to `gemma2-9b-it` to obtain a JSON patch, applies the patch, commits changes, and returns the updated state to keep the frontend form synchronized.

3. **`get_interaction_history`**
   * **Trigger**: Triggers on questions seeking past records (e.g. *"What did we last discuss with Dr. Sharma?"*).
   * **Operation**: Extracts the HCP's name using the LLM, fuzzy-matches the name in the database, queries the `interactions` table for all previous records with that doctor, and returns a formatted markdown list of past discussions.

4. **`suggest_follow_up_actions`**
   * **Trigger**: Fired conditionally after a successful execution of `log_interaction`.
   * **Operation**: Escales execution to `llama-3.3-70b-versatile` to analyze the meeting topics, sentiment, and outcomes. It generates exactly 3 clinical next-best-actions (e.g. *"Invite Dr. Jane Doe to upcoming Advisory Board"*, *"Send side-effects slides"*), saves them in the database, and populates the **AI Suggested Follow-ups** section in the UI.

5. **`analyze_sentiment`**
   * **Trigger**: Triggers when user asks to analyze sentiment of a block of text.
   * **Operation**: Uses `gemma2-9b-it` to classify the sentiment as Positive, Neutral, or Negative and outputs a short clinical rationale.

6. **`summarize_voice_note`**
   * **Trigger**: Triggers when clicking the microphone button inside the Topics field.
   * **Operation**: Validates that the "Consent Voice" toggle is active. If checked, it uses `llama-3.3-70b-versatile` to summarize a detailed voice memo transcript into a clean, bulleted "Topics Discussed" summary. If consent is unchecked, it refuses the action.

---

## 🔒 Security & HIPAA
The application enforces compliance warnings. All logs are checked for PHI (Protected Health Information) indicators. The voice recording transcription requires explicit consent before activation.
