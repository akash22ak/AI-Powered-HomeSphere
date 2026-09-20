from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from .. import models, schemas, auth
from ..database import get_db

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/agents", response_model=List[schemas.UserOut])
def list_agents(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    return db.query(models.User).filter(models.User.role == models.UserRole.agent).all()


@router.post("/agents", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def add_agent(
    payload: schemas.UserCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    if payload.role != models.UserRole.agent:
        raise HTTPException(status_code=400, detail="role must be 'agent' for this endpoint")
    existing = db.query(models.User).filter(models.User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    agent = models.User(
        role=models.UserRole.agent,
        name=payload.name,
        email=payload.email,
        phone=payload.phone,
        password_hash=auth.hash_password(payload.password),
    )
    db.add(agent)
    db.commit()
    db.refresh(agent)
    return agent


@router.delete("/agents/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_agent(
    agent_id: int,
    reassign_to_agent_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    """
    Deletes an agent, but first reassigns their managed properties and pending
    interests to another agent — preserving referential integrity, matching the
    original DeleteAgent.java behavior of not orphaning properties/contacts.
    """
    agent = db.query(models.User).filter(
        models.User.user_id == agent_id, models.User.role == models.UserRole.agent
    ).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    replacement = db.query(models.User).filter(
        models.User.user_id == reassign_to_agent_id, models.User.role == models.UserRole.agent
    ).first()
    if not replacement:
        raise HTTPException(status_code=400, detail="reassign_to_agent_id must be a valid existing agent")

    db.query(models.AgentAssignment).filter(models.AgentAssignment.agent_id == agent_id).update(
        {models.AgentAssignment.agent_id: reassign_to_agent_id}
    )
    db.query(models.Interest).filter(
        models.Interest.agent_id == agent_id, models.Interest.status == models.InterestStatus.pending
    ).update({models.Interest.agent_id: reassign_to_agent_id})

    db.delete(agent)
    db.commit()
    return None


@router.get("/transactions", response_model=List[schemas.TransactionOut])
def all_transactions(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.require_role(models.UserRole.admin)),
):
    return db.query(models.Transaction).order_by(models.Transaction.transaction_date.desc()).all()
