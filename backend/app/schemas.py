from pydantic import BaseModel
from typing import List, Optional, Literal
from datetime import datetime


class Question(BaseModel):
    id: str
    text: str
    type: Literal["text", "number"] = "text"
    required: bool = True


class QuestionBank(BaseModel):
    questions: List[Question]


class SurveyCreate(BaseModel):
    title: str
    description: Optional[str] = None
    question_bank: QuestionBank


class SurveyResponse(BaseModel):
    id: int
    title: str
    description: Optional[str]
    question_bank: dict

    class Config:
        from_attributes = True


class AnswerInput(BaseModel):
    answer: str


class ChatStartResponse(BaseModel):
    response_id: int
    question: Question


class ChatRespondResponse(BaseModel):
    question: Optional[Question] = None
    message: Optional[str] = None
