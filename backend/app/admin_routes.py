from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import func
from .database import get_db
from .models import Survey, Response
from .schemas import SurveyCreate
from typing import List, Optional
from pydantic import BaseModel
from datetime import datetime, timedelta
import logging
import csv
import io

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["Admin"])


class DashboardStats(BaseModel):
    total_surveys: int
    total_responses: int
    active_surveys: int


class AnalyticsStats(BaseModel):
    total_surveys: int
    total_responses: int
    completed_responses: int
    completion_rate: float


class SurveyListItem(BaseModel):
    id: int
    title: str
    description: Optional[str]
    question_count: int
    response_count: int

    class Config:
        from_attributes = True


class ResponseDetail(BaseModel):
    id: int
    survey_id: int
    answers: dict
    start_time: Optional[datetime]
    end_time: Optional[datetime]

    class Config:
        from_attributes = True


class ResponseListItem(BaseModel):
    """Response item for the admin responses list view."""
    id: int
    survey_id: int
    survey_title: str
    start_time: Optional[datetime]
    end_time: Optional[datetime]
    answers_count: int
    status: str  # "Completed", "In Progress", or "Abandoned"

    class Config:
        from_attributes = True


class SurveyWithResponses(BaseModel):
    id: int
    title: str
    description: Optional[str]
    question_bank: dict
    responses: List[ResponseDetail]

    class Config:
        from_attributes = True


class QuestionColumn(BaseModel):
    """Represents a question column for tabular view."""
    id: str
    text: str
    type: str


class TabularResponseRow(BaseModel):
    """One response row for the data grid."""
    id: int
    started_at: Optional[str]
    completed_at: Optional[str]
    duration: Optional[str]
    status: str  # "Completed", "In Progress", or "Abandoned"
    answers: dict  # {question_id: answer_value}


class TabularResponsesData(BaseModel):
    """Tabular data format for Excel-style grid."""
    survey_id: int
    survey_title: str
    survey_description: Optional[str]
    questions: List[QuestionColumn]
    responses: List[TabularResponseRow]


@router.get("/dashboard/stats", response_model=DashboardStats)
def get_dashboard_stats(db: Session = Depends(get_db)):
    """Get dashboard statistics for admin panel."""
    total_surveys = db.query(func.count(Survey.id)).scalar() or 0
    total_responses = db.query(func.count(Response.id)).scalar() or 0
    
    # Active surveys = surveys with at least one question
    active_surveys = db.query(func.count(Survey.id)).filter(
        Survey.question_bank.isnot(None)
    ).scalar() or 0
    
    return DashboardStats(
        total_surveys=total_surveys,
        total_responses=total_responses,
        active_surveys=active_surveys
    )


@router.get("/surveys", response_model=List[SurveyListItem])
def get_admin_surveys(db: Session = Depends(get_db)):
    """Get all surveys with response counts for admin panel."""
    surveys = db.query(Survey).all()
    result = []
    
    for survey in surveys:
        response_count = db.query(func.count(Response.id)).filter(
            Response.survey_id == survey.id
        ).scalar() or 0
        
        question_count = 0
        if survey.question_bank and "questions" in survey.question_bank:
            question_count = len(survey.question_bank["questions"])
        
        result.append(SurveyListItem(
            id=survey.id,
            title=survey.title,
            description=survey.description,
            question_count=question_count,
            response_count=response_count
        ))
    
    return result


@router.get("/surveys/{survey_id}", response_model=SurveyWithResponses)
def get_survey_with_responses(survey_id: int, db: Session = Depends(get_db)):
    """Get a specific survey with all its responses."""
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    
    if not survey:
        raise HTTPException(status_code=404, detail="Survey not found")
    
    responses = db.query(Response).filter(Response.survey_id == survey_id).all()
    
    response_details = [
        ResponseDetail(
            id=r.id,
            survey_id=r.survey_id,
            answers=r.answers or {},
            start_time=r.start_time,
            end_time=r.end_time
        )
        for r in responses
    ]
    
    return SurveyWithResponses(
        id=survey.id,
        title=survey.title,
        description=survey.description,
        question_bank=survey.question_bank or {},
        responses=response_details
    )


@router.get("/survey-responses/{survey_id}", response_model=TabularResponsesData)
def get_survey_responses_tabular(survey_id: int, db: Session = Depends(get_db)):
    """Get survey responses in tabular format for Excel-style data grid."""
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    
    if not survey:
        raise HTTPException(status_code=404, detail="Survey not found")
    
    # Auto-clean: Delete abandoned responses (no answers) older than 10 minutes for this survey
    ten_minutes_ago = datetime.utcnow() - timedelta(minutes=10)
    abandoned_responses = db.query(Response).filter(
        Response.survey_id == survey_id,
        Response.end_time.is_(None),
        Response.start_time < ten_minutes_ago
    ).all()
    
    deleted_count = 0
    for response in abandoned_responses:
        if not response.answers or len(response.answers) == 0:
            db.delete(response)
            deleted_count += 1
    
    if deleted_count > 0:
        db.commit()
        logger.info(f"[ADMIN] Auto-cleaned {deleted_count} abandoned responses for survey {survey_id}")
    
    # Extract questions from question_bank
    questions = []
    question_bank = survey.question_bank or {}
    if "questions" in question_bank:
        for q in question_bank["questions"]:
            questions.append(QuestionColumn(
                id=q.get("id", ""),
                text=q.get("text", ""),
                type=q.get("type", "text")
            ))
    
    # Get responses and transform to tabular format
    responses = db.query(Response).filter(Response.survey_id == survey_id).order_by(Response.id.desc()).all()
    
    tabular_responses = []
    for response in responses:
        # Calculate duration
        duration = None
        if response.start_time and response.end_time:
            diff = response.end_time - response.start_time
            total_seconds = int(diff.total_seconds())
            minutes = total_seconds // 60
            seconds = total_seconds % 60
            duration = f"{minutes}m {seconds}s"
        
        # Flatten answers - extract just the answer value for each question
        flat_answers = {}
        if response.answers:
            for question_id, answer_data in response.answers.items():
                if isinstance(answer_data, dict):
                    flat_answers[question_id] = answer_data.get("answer", "-")
                else:
                    flat_answers[question_id] = str(answer_data) if answer_data else "-"
        
        # Determine status based on end_time and answers
        # - Completed: end_time is NOT NULL
        # - In Progress: end_time is NULL AND answers exist
        # - Abandoned: end_time is NULL AND answers empty
        if response.end_time is not None:
            status = "Completed"
        elif response.answers and len(response.answers) > 0:
            status = "In Progress"
        else:
            status = "Abandoned"
        
        tabular_responses.append(TabularResponseRow(
            id=response.id,
            started_at=response.start_time.isoformat() if response.start_time else None,
            completed_at=response.end_time.isoformat() if response.end_time else None,
            duration=duration,
            status=status,
            answers=flat_answers
        ))
    
    return TabularResponsesData(
        survey_id=survey.id,
        survey_title=survey.title,
        survey_description=survey.description,
        questions=questions,
        responses=tabular_responses
    )


@router.get("/survey-responses/{survey_id}/export")
def export_survey_csv(survey_id: int, db: Session = Depends(get_db)):
    """Export responses for a specific survey as CSV."""
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    
    if not survey:
        raise HTTPException(status_code=404, detail="Survey not found")
    
    # Get questions
    questions = []
    question_bank = survey.question_bank or {}
    if "questions" in question_bank:
        questions = question_bank["questions"]
    
    # Get responses
    responses = db.query(Response).filter(Response.survey_id == survey_id).order_by(Response.id).all()
    
    # Create CSV
    output = io.StringIO()
    writer = csv.writer(output)
    
    # Write header
    header = ["Response ID", "Started At", "Completed At", "Duration"]
    for q in questions:
        header.append(q.get("text", q.get("id", "Question")))
    writer.writerow(header)
    
    # Write data rows
    for response in responses:
        # Calculate duration
        duration = "-"
        if response.start_time and response.end_time:
            diff = response.end_time - response.start_time
            total_seconds = int(diff.total_seconds())
            minutes = total_seconds // 60
            seconds = total_seconds % 60
            duration = f"{minutes}m {seconds}s"
        
        row = [
            response.id,
            response.start_time.isoformat() if response.start_time else "-",
            response.end_time.isoformat() if response.end_time else "-",
            duration
        ]
        
        # Add answers in question order
        for q in questions:
            q_id = q.get("id", "")
            answer = "-"
            if response.answers and q_id in response.answers:
                answer_data = response.answers[q_id]
                if isinstance(answer_data, dict):
                    answer = answer_data.get("answer", "-") or "-"
                else:
                    answer = str(answer_data) if answer_data else "-"
            row.append(answer)
        
        writer.writerow(row)
    
    output.seek(0)
    
    # Generate filename
    safe_title = "".join(c for c in survey.title if c.isalnum() or c in (' ', '-', '_')).strip()
    filename = f"{safe_title}_responses_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    
    logger.info(f"[ADMIN] Exported CSV for survey {survey_id} with {len(responses)} responses")
    
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=\"{filename}\""}
    )


@router.post("/surveys/create")
def create_survey_admin(data: SurveyCreate, db: Session = Depends(get_db)):
    """Create a new survey from admin panel."""
    logger.info(f"[ADMIN] Creating survey: {data.title}")
    
    survey = Survey(
        title=data.title,
        description=data.description,
        question_bank=data.question_bank.model_dump()
    )
    db.add(survey)
    db.commit()
    db.refresh(survey)
    
    logger.info(f"[ADMIN] Survey created with ID: {survey.id}")
    
    return {
        "id": survey.id,
        "title": survey.title,
        "description": survey.description,
        "message": "Survey created successfully"
    }


@router.delete("/surveys/{survey_id}")
def delete_survey(survey_id: int, db: Session = Depends(get_db)):
    """Delete a survey and all its responses."""
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    
    if not survey:
        raise HTTPException(status_code=404, detail="Survey not found")
    
    # Delete associated responses first
    db.query(Response).filter(Response.survey_id == survey_id).delete()
    
    # Delete survey
    db.delete(survey)
    db.commit()
    
    return {"message": f"Survey {survey_id} deleted successfully"}


@router.get("/responses/{response_id}", response_model=ResponseDetail)
def get_response_detail(response_id: int, db: Session = Depends(get_db)):
    """Get detailed view of a single response."""
    response = db.query(Response).filter(Response.id == response_id).first()
    
    if not response:
        raise HTTPException(status_code=404, detail="Response not found")
    
    return ResponseDetail(
        id=response.id,
        survey_id=response.survey_id,
        answers=response.answers or {},
        start_time=response.start_time,
        end_time=response.end_time
    )


@router.get("/responses", response_model=List[ResponseListItem])
def get_all_responses(db: Session = Depends(get_db)):
    """Get all responses with survey titles for admin panel."""
    
    # Auto-clean: Delete abandoned responses (no answers) older than 10 minutes
    ten_minutes_ago = datetime.utcnow() - timedelta(minutes=10)
    abandoned_responses = db.query(Response).filter(
        Response.end_time.is_(None),
        Response.start_time < ten_minutes_ago
    ).all()
    
    deleted_count = 0
    for response in abandoned_responses:
        # Only delete if no answers
        if not response.answers or len(response.answers) == 0:
            db.delete(response)
            deleted_count += 1
    
    if deleted_count > 0:
        db.commit()
        logger.info(f"[ADMIN] Auto-cleaned {deleted_count} abandoned responses older than 10 minutes")
    
    # Fetch remaining responses
    responses = db.query(Response).order_by(Response.id.desc()).all()
    result = []
    
    for response in responses:
        # Get survey title
        survey = db.query(Survey).filter(Survey.id == response.survey_id).first()
        survey_title = survey.title if survey else "Unknown Survey"
        
        # Count answers
        answers_count = len(response.answers) if response.answers else 0
        
        # Determine status
        # - Completed: end_time is NOT NULL
        # - In Progress: end_time is NULL AND answers exist
        # - Abandoned: end_time is NULL AND answers empty
        if response.end_time is not None:
            status = "Completed"
        elif response.answers and len(response.answers) > 0:
            status = "In Progress"
        else:
            status = "Abandoned"
        
        result.append(ResponseListItem(
            id=response.id,
            survey_id=response.survey_id,
            survey_title=survey_title,
            start_time=response.start_time,
            end_time=response.end_time,
            answers_count=answers_count,
            status=status
        ))
    
    return result


@router.delete("/response/{response_id}")
def delete_response(response_id: int, db: Session = Depends(get_db)):
    """Delete a single response by ID."""
    response = db.query(Response).filter(Response.id == response_id).first()
    
    if not response:
        raise HTTPException(status_code=404, detail="Response not found")
    
    db.delete(response)
    db.commit()
    
    logger.info(f"[ADMIN] Deleted response ID: {response_id}")
    
    return {"message": f"Response {response_id} deleted successfully"}


@router.get("/analytics", response_model=AnalyticsStats)
def get_analytics(db: Session = Depends(get_db)):
    """Get analytics data for admin dashboard."""
    total_surveys = db.query(func.count(Survey.id)).scalar() or 0
    total_responses = db.query(func.count(Response.id)).scalar() or 0
    
    # Completed responses = responses where end_time IS NOT NULL
    completed_responses = db.query(func.count(Response.id)).filter(
        Response.end_time.isnot(None)
    ).scalar() or 0
    
    # Calculate completion rate
    completion_rate = 0.0
    if total_responses > 0:
        completion_rate = round((completed_responses / total_responses) * 100, 2)
    
    return AnalyticsStats(
        total_surveys=total_surveys,
        total_responses=total_responses,
        completed_responses=completed_responses,
        completion_rate=completion_rate
    )


@router.get("/export/csv")
def export_csv(db: Session = Depends(get_db)):
    """Export all responses as CSV file with flattened question-answer pairs."""
    responses = db.query(Response).order_by(Response.id).all()
    
    # Create CSV in memory
    output = io.StringIO()
    writer = csv.writer(output)
    
    # Write header
    writer.writerow([
        "Response ID",
        "Survey Title",
        "Question ID",
        "Question Text",
        "Answer",
        "Timestamp"
    ])
    
    # Write data rows - each row is one question-answer pair
    for response in responses:
        # Get survey title
        survey = db.query(Survey).filter(Survey.id == response.survey_id).first()
        survey_title = survey.title if survey else "Unknown Survey"
        
        # Flatten answers - each answer becomes a row
        if response.answers:
            for question_id, answer_data in response.answers.items():
                # Handle both dict format and simple value format
                if isinstance(answer_data, dict):
                    question_text = answer_data.get("question_text", "")
                    answer_value = answer_data.get("answer", "")
                    timestamp = answer_data.get("timestamp", "")
                else:
                    question_text = ""
                    answer_value = str(answer_data)
                    timestamp = ""
                
                writer.writerow([
                    response.id,
                    survey_title,
                    question_id,
                    question_text,
                    answer_value,
                    timestamp
                ])
        else:
            # If no answers, still include the response with empty answer fields
            writer.writerow([
                response.id,
                survey_title,
                "",
                "",
                "",
                ""
            ])
    
    # Reset buffer position
    output.seek(0)
    
    # Generate filename with timestamp
    filename = f"survey_responses_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    
    logger.info(f"[ADMIN] Exported CSV with {len(responses)} responses")
    
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )
