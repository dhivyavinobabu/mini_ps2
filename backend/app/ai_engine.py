"""
AI Engine Module for Smart Survey Platform
Integrates Groq LLM for adaptive survey branching
"""

import os
import json
import logging
import requests
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

logger = logging.getLogger(__name__)

# Groq API configuration
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "llama3-8b-8192"


def call_groq_llm(prompt: str) -> dict | None:
    """
    Call Groq LLM API with the given prompt.
    
    Args:
        prompt: The prompt to send to the LLM
        
    Returns:
        Parsed JSON response from LLM, or None if failed
    """
    if not GROQ_API_KEY or GROQ_API_KEY == "your_groq_api_key_here":
        logger.warning("[AI] GROQ_API_KEY not configured - AI branching disabled")
        return None
    
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json"
    }
    
    payload = {
        "model": GROQ_MODEL,
        "messages": [
            {
                "role": "system",
                "content": "You are an AI assistant that helps with survey branching logic. You must respond ONLY with valid JSON. No explanations, no markdown, just pure JSON."
            },
            {
                "role": "user",
                "content": prompt
            }
        ],
        "temperature": 0.0,
        "max_tokens": 100
    }
    
    try:
        response = requests.post(
            GROQ_API_URL,
            headers=headers,
            json=payload,
            timeout=10
        )
        response.raise_for_status()
        
        data = response.json()
        content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
        
        # Clean up response - remove markdown code blocks if present
        content = content.strip()
        if content.startswith("```json"):
            content = content[7:]
        if content.startswith("```"):
            content = content[3:]
        if content.endswith("```"):
            content = content[:-3]
        content = content.strip()
        
        # Parse JSON response
        result = json.loads(content)
        logger.info(f"[AI] LLM response parsed successfully: {result}")
        return result
        
    except requests.exceptions.Timeout:
        logger.error("[AI] Groq API request timed out")
        return None
    except requests.exceptions.RequestException as e:
        logger.error(f"[AI] Groq API request failed: {e}")
        return None
    except json.JSONDecodeError as e:
        logger.error(f"[AI] Failed to parse LLM response as JSON: {e}")
        return None
    except Exception as e:
        logger.error(f"[AI] Unexpected error in call_groq_llm: {e}")
        return None


def ai_decide_next_question(
    user_answer: str,
    current_question: dict,
    all_questions: list
) -> str | None:
    """
    Use AI to decide the next question based on branching rules.
    
    Args:
        user_answer: The user's answer to the current question
        current_question: The current question dict with potential branching_rules
        all_questions: List of all questions in the survey
        
    Returns:
        The next question ID if AI decides to branch, or None to use default sequential logic
    """
    # Check if current question has branching rules
    branching_rules = current_question.get("branching_rules", [])
    
    if not branching_rules:
        logger.debug(f"[AI] No branching rules for question {current_question.get('id')}")
        return None
    
    # Build list of valid question IDs for validation
    valid_question_ids = {q.get("id") for q in all_questions if q.get("id")}
    
    # Build the prompt for AI
    rules_text = "\n".join([
        f"- Rule {i+1}: If condition \"{rule.get('condition_text', '')}\" is met, go to question ID: \"{rule.get('target_question_id', rule.get('next_question_id', ''))}\""
        for i, rule in enumerate(branching_rules)
    ])
    
    prompt = f"""You are evaluating survey branching rules.

Current Question: "{current_question.get('text', '')}"
Question Type: {current_question.get('type', 'text')}
User's Answer: "{user_answer}"

Branching Rules:
{rules_text}

Based on the user's answer, determine which rule applies (if any).
If a rule applies, respond with JSON: {{"next_question_id": "qX"}}
If no rule applies, respond with JSON: {{"next_question_id": null}}

Respond with ONLY the JSON object, nothing else."""

    logger.info(f"[AI] Evaluating branching for question {current_question.get('id')} with answer: {user_answer}")
    
    # Call LLM
    result = call_groq_llm(prompt)
    
    if result is None:
        logger.warning("[AI] LLM call failed, using fallback logic")
        return None
    
    # Extract and validate next_question_id
    next_question_id = result.get("next_question_id")
    
    if next_question_id is None:
        logger.info("[AI] AI decided no branching rule applies")
        return None
    
    # Validate the question ID exists
    if next_question_id not in valid_question_ids:
        logger.warning(f"[AI] AI returned invalid question ID: {next_question_id}")
        return None
    
    logger.info(f"[AI] AI decided to branch to question: {next_question_id}")
    return next_question_id


def find_question_by_id(question_id: str, questions: list) -> dict | None:
    """
    Find a question in the list by its ID.
    
    Args:
        question_id: The ID of the question to find
        questions: List of all questions
        
    Returns:
        The question dict if found, None otherwise
    """
    for question in questions:
        if question.get("id") == question_id:
            return question
    return None


def get_question_index(question_id: str, questions: list) -> int:
    """
    Get the index of a question in the list by its ID.
    
    Args:
        question_id: The ID of the question to find
        questions: List of all questions
        
    Returns:
        The index if found, -1 otherwise
    """
    for i, question in enumerate(questions):
        if question.get("id") == question_id:
            return i
    return -1
