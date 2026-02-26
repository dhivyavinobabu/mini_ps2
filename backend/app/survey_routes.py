from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from .database import get_db
from .models import Survey
from .schemas import SurveyCreate

router = APIRouter(prefix="/survey", tags=["Survey"])


@router.post("/create")
def create_survey(data: SurveyCreate, db: Session = Depends(get_db)):
    survey = Survey(
        title=data.title,
        description=data.description,
        question_bank=data.question_bank.model_dump()
    )
    db.add(survey)
    db.commit()
    db.refresh(survey)
    return survey


@router.get("/list")
def list_surveys(db: Session = Depends(get_db)):
    return db.query(Survey).all()