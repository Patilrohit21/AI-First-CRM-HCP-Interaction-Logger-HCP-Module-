from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime

# HCP Schemas
class HCPBase(BaseModel):
    name: str
    specialty: Optional[str] = None
    email: Optional[str] = None
    hospital: Optional[str] = None

class HCPCreate(HCPBase):
    pass

class HCP(HCPBase):
    id: int

    class Config:
        from_attributes = True

# Material Schemas
class MaterialBase(BaseModel):
    name: str
    type: Optional[str] = None
    url: Optional[str] = None

class MaterialCreate(MaterialBase):
    pass

class Material(MaterialBase):
    id: int

    class Config:
        from_attributes = True

# Sample Schemas
class SampleBase(BaseModel):
    name: str

class SampleCreate(SampleBase):
    pass

class Sample(SampleBase):
    id: int

    class Config:
        from_attributes = True

# Interaction Sample join schemas
class InteractionSampleBase(BaseModel):
    sample_id: int
    quantity: int

class InteractionSampleCreate(InteractionSampleBase):
    pass

class InteractionSampleDetail(BaseModel):
    sample: Sample
    quantity: int

    class Config:
        from_attributes = True

# Follow-up Action Schemas
class FollowUpActionBase(BaseModel):
    suggestion_text: str
    status: str = "Suggested"  # Suggested, Accepted, Rejected

class FollowUpActionCreate(FollowUpActionBase):
    pass

class FollowUpAction(FollowUpActionBase):
    id: int
    interaction_id: int

    class Config:
        from_attributes = True

# Interaction Schemas
class InteractionBase(BaseModel):
    hcp_id: int
    type: str  # Meeting, Call, Email, Conference
    datetime: datetime
    attendees: Optional[List[str]] = []
    topics: Optional[str] = None
    sentiment: Optional[str] = None  # Positive, Neutral, Negative
    outcomes: Optional[str] = None
    follow_up_actions: Optional[str] = None

class InteractionCreate(InteractionBase):
    material_ids: Optional[List[int]] = []
    samples: Optional[List[InteractionSampleBase]] = []

class InteractionPatch(BaseModel):
    hcp_id: Optional[int] = None
    type: Optional[str] = None
    datetime: Optional[datetime] = None
    attendees: Optional[List[str]] = None
    topics: Optional[str] = None
    sentiment: Optional[str] = None
    outcomes: Optional[str] = None
    follow_up_actions: Optional[str] = None
    material_ids: Optional[List[int]] = None
    samples: Optional[List[InteractionSampleBase]] = None

class Interaction(InteractionBase):
    id: int
    materials: List[Material] = []
    samples_association: List[InteractionSampleDetail] = Field(..., alias="samples_association")
    suggested_follow_ups: List[FollowUpAction] = []

    class Config:
        from_attributes = True
        populate_by_name = True

# Agent Chat Schemas
class ChatRequest(BaseModel):
    session_id: str
    message: str
    voice_consent: Optional[bool] = False

class ChatResponse(BaseModel):
    reply: str
    structured_update: Optional[Dict[str, Any]] = None
    suggestions: Optional[List[str]] = None
