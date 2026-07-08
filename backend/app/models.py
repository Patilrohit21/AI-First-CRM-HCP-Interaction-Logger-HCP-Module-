from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, Table, JSON
from sqlalchemy.orm import relationship
from .database import Base
import datetime

# Association table for Interaction <-> Material
interaction_materials = Table(
    "interaction_materials",
    Base.metadata,
    Column("interaction_id", Integer, ForeignKey("interactions.id", ondelete="CASCADE"), primary_key=True),
    Column("material_id", Integer, ForeignKey("materials.id", ondelete="CASCADE"), primary_key=True),
)

# Association table for Interaction <-> Sample (with quantity distributed)
class InteractionSample(Base):
    __tablename__ = "interaction_samples"
    interaction_id = Column(Integer, ForeignKey("interactions.id", ondelete="CASCADE"), primary_key=True)
    sample_id = Column(Integer, ForeignKey("samples.id", ondelete="CASCADE"), primary_key=True)
    quantity = Column(Integer, default=1)

    # Relationships
    interaction = relationship("Interaction", back_populates="samples_association")
    sample = relationship("Sample")

class HCP(Base):
    __tablename__ = "hcps"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True, nullable=False)
    specialty = Column(String, nullable=True)
    email = Column(String, unique=True, index=True, nullable=True)
    hospital = Column(String, nullable=True)

    # Relationships
    interactions = relationship("Interaction", back_populates="hcp")

class Material(Base):
    __tablename__ = "materials"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True, nullable=False)
    type = Column(String, nullable=True)  # PDF, Brochure, Slides, etc.
    url = Column(String, nullable=True)

class Sample(Base):
    __tablename__ = "samples"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, index=True, nullable=False)

class Interaction(Base):
    __tablename__ = "interactions"
    id = Column(Integer, primary_key=True, index=True)
    hcp_id = Column(Integer, ForeignKey("hcps.id", ondelete="CASCADE"), nullable=False)
    type = Column(String, nullable=False)  # Meeting, Call, Email, Conference
    datetime = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    attendees = Column(JSON, nullable=True)  # List of attendee names
    topics = Column(Text, nullable=True)
    sentiment = Column(String, nullable=True)  # Positive, Neutral, Negative
    outcomes = Column(Text, nullable=True)
    follow_up_actions = Column(Text, nullable=True)

    # Relationships
    hcp = relationship("HCP", back_populates="interactions")
    materials = relationship("Material", secondary=interaction_materials)
    samples_association = relationship("InteractionSample", back_populates="interaction", cascade="all, delete-orphan")
    suggested_follow_ups = relationship("FollowUpAction", back_populates="interaction", cascade="all, delete-orphan")

class FollowUpAction(Base):
    __tablename__ = "follow_up_actions"
    id = Column(Integer, primary_key=True, index=True)
    interaction_id = Column(Integer, ForeignKey("interactions.id", ondelete="CASCADE"), nullable=False)
    suggestion_text = Column(Text, nullable=False)
    status = Column(String, default="Suggested")  # Suggested, Accepted, Rejected

    # Relationships
    interaction = relationship("Interaction", back_populates="suggested_follow_ups")
