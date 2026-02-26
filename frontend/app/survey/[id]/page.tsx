"use client";

import { useState, useEffect, useRef, use } from "react";
import { useRouter } from "next/navigation";
import axios from "axios";

interface Question {
  id: string;
  text: string;
  type: "text" | "number";
  required: boolean;
}

interface Message {
  sender: "bot" | "user";
  text: string;
  isError?: boolean;
}

interface Survey {
  id: number;
  title: string;
  description: string | null;
  question_bank: {
    questions: Question[];
  };
}

export default function SurveyChat({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const surveyId = parseInt(resolvedParams.id);
  
  const router = useRouter();
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [responseId, setResponseId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [showSuccess, setShowSuccess] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chatContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (surveyId) {
      fetchSurveyAndStart();
    }
  }, [surveyId]);

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTo({
        top: chatContainerRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages, isLoading]);

  useEffect(() => {
    if (!isLoading && !isCompleted && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isLoading, isCompleted]);

  const fetchSurveyAndStart = async () => {
    setMessages([]);
    setInput("");
    setIsCompleted(false);
    setIsLoading(true);
    setCurrentQuestion(null);
    setShowSuccess(false);

    try {
      // Fetch survey details first
      const surveyRes = await axios.get(`http://127.0.0.1:8000/survey/list`);
      const foundSurvey = surveyRes.data.find((s: Survey) => s.id === surveyId);
      
      if (!foundSurvey) {
        setMessages([{ sender: "bot", text: "Survey not found. Please select a valid survey." }]);
        setIsLoading(false);
        return;
      }
      
      setSurvey(foundSurvey);
      setTotalQuestions(foundSurvey.question_bank?.questions?.length || 0);

      // Start the survey
      const res = await axios.post(`http://127.0.0.1:8000/chat/start/${surveyId}`);
      setResponseId(res.data.response_id);

      if (res.data.question) {
        const question = res.data.question as Question;
        setCurrentQuestion(question);
        setCurrentQuestionIndex(1);
        
        // Add welcome message then question
        setMessages([
          { sender: "bot", text: `Welcome to "${foundSurvey.title}"! Let's get started.` },
          { sender: "bot", text: question.text },
        ]);
      }
    } catch (error: any) {
      console.error(error);
      const errorMsg =
        error.response?.data?.detail ||
        "Failed to start survey. Please try again.";
      setMessages([{ sender: "bot", text: errorMsg }]);
    }

    setIsLoading(false);
  };

  const validateInput = (value: string): string | null => {
    if (!currentQuestion) return null;

    const trimmed = value.trim();

    if (currentQuestion.required && !trimmed) {
      return "This field is required. Please provide an answer.";
    }

    if (currentQuestion.type === "number" && trimmed) {
      if (isNaN(Number(trimmed))) {
        return "Please enter a valid number.";
      }
    }

    return null;
  };

  const sendMessage = async () => {
    if (!responseId || isCompleted || isLoading) return;

    const userText = input.trim();

    const validationError = validateInput(input);
    if (validationError) {
      setMessages((prev) => [
        ...prev,
        { sender: "user", text: userText || "(empty)" },
        { sender: "bot", text: validationError, isError: true },
      ]);
      return;
    }

    setInput("");
    setMessages((prev) => [...prev, { sender: "user", text: userText }]);
    setIsLoading(true);

    try {
      const res = await axios.post(
        `http://127.0.0.1:8000/chat/respond/${responseId}`,
        { answer: userText }
      );

      // Handle empty answer error from backend
      if (res.data.error) {
        setMessages((prev) => [
          ...prev,
          { sender: "bot", text: res.data.error, isError: true },
        ]);
        // Don't increment question, just show error
        setIsLoading(false);
        return;
      }

      if (res.data.message) {
        setMessages((prev) => [
          ...prev,
          { sender: "bot", text: "Thank you for completing the survey!" },
        ]);
        setCurrentQuestion(null);
        setIsCompleted(true);
        setShowSuccess(true);
      } else if (res.data.question) {
        const question = res.data.question as Question;
        setCurrentQuestion(question);
        setCurrentQuestionIndex((prev) => prev + 1);
        setMessages((prev) => [
          ...prev,
          { sender: "bot", text: question.text },
        ]);
      }
    } catch (error: any) {
      console.error(error);
      const errorMsg =
        error.response?.data?.detail ||
        "Failed to send response. Please try again.";
      setMessages((prev) => [...prev, { sender: "bot", text: errorMsg, isError: true }]);
    }

    setIsLoading(false);
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const isInputDisabled = isCompleted || isLoading;
  const progressPercent = totalQuestions > 0 ? (currentQuestionIndex / totalQuestions) * 100 : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 flex flex-col">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-gray-100 sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between">
          <button
            onClick={() => router.push("/survey")}
            className="flex items-center gap-2 text-gray-600 hover:text-gray-800 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            <span className="hidden sm:inline">Back to Surveys</span>
          </button>
          
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-500 rounded-lg flex items-center justify-center">
              <svg
                className="w-4 h-4 text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                />
              </svg>
            </div>
            <span className="font-semibold text-gray-800 hidden sm:inline">
              {survey?.title || "Survey"}
            </span>
          </div>

          {/* Progress Indicator */}
          {!isCompleted && totalQuestions > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">
                {currentQuestionIndex} / {totalQuestions}
              </span>
            </div>
          )}
        </div>
        
        {/* Progress Bar */}
        {!isCompleted && totalQuestions > 0 && (
          <div className="h-1 bg-gray-100">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        )}
      </header>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col max-w-3xl w-full mx-auto px-4 py-6">
        {/* Chat Container */}
        <div
          ref={chatContainerRef}
          className="flex-1 bg-white rounded-2xl shadow-lg p-4 sm:p-6 flex flex-col space-y-4 min-h-[400px] max-h-[600px] overflow-y-auto scroll-smooth"
        >
          {messages.length === 0 && !isLoading && (
            <div className="flex-1 flex items-center justify-center text-gray-400">
              <div className="text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500 mx-auto mb-3"></div>
                Starting survey...
              </div>
            </div>
          )}

          {messages.map((msg, index) => (
            <div
              key={index}
              className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[80%] p-4 rounded-2xl ${
                  msg.sender === "bot"
                    ? msg.isError
                      ? "bg-red-50 text-red-700 border border-red-200 rounded-bl-none"
                      : "bg-gray-100 text-gray-800 rounded-bl-none"
                    : "bg-gradient-to-r from-blue-500 to-purple-500 text-white rounded-br-none shadow-md"
                }`}
              >
                {msg.isError && (
                  <span className="mr-2">⚠️</span>
                )}
                {msg.text}
              </div>
            </div>
          ))}

          {/* Typing Indicator */}
          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 p-4 rounded-2xl rounded-bl-none flex items-center gap-1">
                <div className="flex space-x-1">
                  <div
                    className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                    style={{ animationDelay: "0ms" }}
                  />
                  <div
                    className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                    style={{ animationDelay: "150ms" }}
                  />
                  <div
                    className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                    style={{ animationDelay: "300ms" }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Success Animation */}
          {showSuccess && (
            <div className="flex justify-center py-4">
              <div className="bg-gradient-to-r from-green-100 to-emerald-100 text-green-700 px-6 py-4 rounded-2xl text-center shadow-md animate-pulse">
                <div className="w-16 h-16 mx-auto bg-gradient-to-r from-green-400 to-emerald-400 rounded-full flex items-center justify-center mb-3">
                  <svg
                    className="w-8 h-8 text-white"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
                <p className="font-semibold text-lg">Survey Completed!</p>
                <p className="text-sm text-green-600 mt-1">Thank you for your feedback</p>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Input Area */}
        <div className="mt-4 bg-white rounded-2xl shadow-lg p-4">
          {currentQuestion && !isCompleted && (
            <div className="mb-3 flex items-center gap-2">
              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
                currentQuestion.type === "number" 
                  ? "bg-blue-100 text-blue-700" 
                  : "bg-purple-100 text-purple-700"
              }`}>
                {currentQuestion.type === "number" ? "Number" : "Text"}
              </span>
              {currentQuestion.required && (
                <span className="text-xs text-red-500">* Required</span>
              )}
            </div>
          )}
          
          <div className="flex gap-3">
            <input
              ref={inputRef}
              type={currentQuestion?.type === "number" ? "number" : "text"}
              className={`flex-1 border border-gray-300 rounded-xl p-4 text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent transition-all ${
                isInputDisabled
                  ? "bg-gray-50 text-gray-500 cursor-not-allowed"
                  : "bg-white"
              }`}
              value={input}
              disabled={isInputDisabled}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder={
                isCompleted
                  ? "Survey completed"
                  : isLoading
                  ? "Please wait..."
                  : "Type your answer..."
              }
            />

            <button
              onClick={sendMessage}
              disabled={isInputDisabled}
              className="px-6 bg-gradient-to-r from-blue-500 to-purple-500 text-white rounded-xl hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center min-w-[80px]"
            >
              {isLoading ? (
                <svg
                  className="animate-spin h-5 w-5"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
              ) : (
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                  />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Restart Button */}
        {isCompleted && (
          <div className="mt-4 flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={fetchSurveyAndStart}
              className="px-6 py-3 bg-white text-purple-600 font-semibold rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 border border-purple-200"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              Retake Survey
            </button>
            <button
              onClick={() => router.push("/survey")}
              className="px-6 py-3 bg-gradient-to-r from-blue-500 to-purple-500 text-white font-semibold rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 10h16M4 14h16M4 18h16"
                />
              </svg>
              Browse Other Surveys
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
