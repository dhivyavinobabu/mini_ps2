from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from .database import get_db
from .models import Survey, Response
from .schemas import AnswerInput, Question
from .ai_engine import ai_decide_next_question, find_question_by_id, get_question_index
from datetime import datetime
import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/chat", tags=["Chat"])


def normalize_question(q: dict) -> dict:
    """Ensure question has all required fields with defaults."""
    return {
        "id": q.get("id", ""),
        "text": q.get("text", ""),
        "type": q.get("type", "text"),
        "required": q.get("required", True)
    }


@router.post("/start/{survey_id}")
def start_chat(survey_id: int, db: Session = Depends(get_db)):
    logger.info(f"[START] Incoming survey_id from request: {survey_id}")
    
    survey = db.query(Survey).filter(Survey.id == survey_id).first()

    if not survey:
        raise HTTPException(status_code=404, detail="Survey not found")

    logger.info(f"[START] Survey fetched from database - survey.id: {survey.id}")

    response = Response(survey_id=survey_id, answers={})
    db.add(response)
    db.commit()
    db.refresh(response)

    first_question = survey.question_bank["questions"][0]
    logger.info(f"[START] First question type: {first_question.get('type', 'text')}")

    return {
        "response_id": response.id,
        "survey_id": survey.id,
        "question": normalize_question(first_question)
    }


@router.post("/respond/{response_id}")
def respond(response_id: int, user_answer: AnswerInput, db: Session = Depends(get_db)):
    logger.info(f"[RESPOND] Incoming response_id: {response_id}")
    
    response = db.query(Response).filter(Response.id == response_id).first()

    if not response:
        raise HTTPException(status_code=404, detail="Response not found")

    logger.info(f"[RESPOND] response.survey_id: {response.survey_id}")

    survey = db.query(Survey).filter(Survey.id == response.survey_id).first()
    
    if not survey:
        raise HTTPException(status_code=404, detail="Survey not found")
    
    logger.info(f"[RESPOND] survey.id from database: {survey.id}")
    
    # Safety check: ensure survey.id matches response.survey_id
    if survey.id != response.survey_id:
        logger.error(f"[RESPOND] Survey ID mismatch! survey.id={survey.id}, response.survey_id={response.survey_id}")
        raise HTTPException(
            status_code=400,
            detail=f"Survey ID mismatch: survey.id={survey.id} does not match response.survey_id={response.survey_id}"
        )
    
    questions = survey.question_bank["questions"]

    answers = response.answers
    current_index = len(answers)

    # Safety check: Ensure current_index is valid
    if current_index >= len(questions):
        # Survey already complete
        response.end_time = datetime.utcnow()
        db.commit()
        return {"message": "Survey Completed ✅"}

    # Store answer using the question's id - strictly from survey.question_bank
    current_question = survey.question_bank["questions"][current_index]
    logger.info(f"[RESPOND] current_question: id={current_question.get('id')}, type={current_question.get('type')}, text={current_question.get('text')[:50] if current_question.get('text') else 'N/A'}...")
    
    # Validate empty answer
    answer_value = user_answer.answer
    if answer_value is None or (isinstance(answer_value, str) and not answer_value.strip()):
        logger.warning(f"[RESPOND] Empty answer received for question {current_question.get('id')}")
        return {
            "error": "Answer cannot be empty",
            "question": normalize_question(current_question)
        }
    
    question_id = current_question.get("id", f"q{current_index+1}")
    
    # Store structured answer object - type strictly from current_question
    answers[question_id] = {
        "question_text": current_question.get("text", ""),
        "type": current_question.get("type", "text"),
        "answer": user_answer.answer,
        "timestamp": datetime.utcnow().isoformat()
    }
    logger.info(f"[RESPOND] Storing answer with type: {current_question.get('type', 'text')}")
    response.answers = answers

    # Check if this was the last question (sequential end)
    if current_index + 1 >= len(questions):
        response.end_time = datetime.utcnow()
        db.commit()
        return {"message": "Survey Completed ✅"}

    # Try AI-based branching first
    next_question = None
    try:
        ai_next_id = ai_decide_next_question(
            user_answer.answer,
            current_question,
            questions
        )
        
        if ai_next_id:
            logger.info(f"[RESPOND] AI branching to question: {ai_next_id}")
            next_question = find_question_by_id(ai_next_id, questions)
            
            if next_question:
                # Update the current index tracker in response metadata
                next_index = get_question_index(ai_next_id, questions)
                logger.info(f"[RESPOND] AI branched to question index: {next_index}")
            else:
                logger.warning(f"[RESPOND] AI returned invalid question ID: {ai_next_id}, falling back to sequential")
                next_question = None
                
    except Exception as e:
        logger.error(f"[RESPOND] AI branching failed with error: {e}, falling back to sequential")
        next_question = None

    # Fallback to sequential logic if AI didn't branch
    if next_question is None:
        next_question = questions[current_index + 1]
        logger.info(f"[RESPOND] Using sequential logic, next question index: {current_index + 1}")

    db.commit()

    return {"question": normalize_question(next_question)}