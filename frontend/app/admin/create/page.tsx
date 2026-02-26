"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import axios from "axios";

interface BranchingRule {
  condition_text: string;
  target_question_id: string;
}

interface Question {
  id: string;
  text: string;
  type: "text" | "number";
  required: boolean;
  branching_rules?: BranchingRule[];
}

export default function CreateSurvey() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [questions, setQuestions] = useState<Question[]>([
    { id: "q1", text: "", type: "text", required: true, branching_rules: [] },
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [expandedBranching, setExpandedBranching] = useState<Set<number>>(new Set());

  const addQuestion = () => {
    const newId = `q${questions.length + 1}`;
    setQuestions([
      ...questions,
      { id: newId, text: "", type: "text", required: true, branching_rules: [] },
    ]);
  };

  const removeQuestion = (index: number) => {
    if (questions.length === 1) return;
    const updated = questions.filter((_, i) => i !== index);
    // Re-index question IDs
    const reindexed = updated.map((q, i) => ({ ...q, id: `q${i + 1}` }));
    setQuestions(reindexed);
    // Update expanded branching set
    const newExpanded = new Set<number>();
    expandedBranching.forEach(idx => {
      if (idx < index) newExpanded.add(idx);
      else if (idx > index) newExpanded.add(idx - 1);
    });
    setExpandedBranching(newExpanded);
  };

  const updateQuestion = (index: number, field: keyof Question, value: any) => {
    const updated = [...questions];
    updated[index] = { ...updated[index], [field]: value };
    setQuestions(updated);
  };

  const toggleBranching = (index: number) => {
    const newExpanded = new Set(expandedBranching);
    if (newExpanded.has(index)) {
      newExpanded.delete(index);
    } else {
      newExpanded.add(index);
    }
    setExpandedBranching(newExpanded);
  };

  const addBranchingRule = (questionIndex: number) => {
    const updated = [...questions];
    const rules = updated[questionIndex].branching_rules || [];
    updated[questionIndex].branching_rules = [
      ...rules,
      { condition_text: "", target_question_id: "" }
    ];
    setQuestions(updated);
  };

  const updateBranchingRule = (
    questionIndex: number,
    ruleIndex: number,
    field: keyof BranchingRule,
    value: string
  ) => {
    const updated = [...questions];
    const rules = [...(updated[questionIndex].branching_rules || [])];
    rules[ruleIndex] = { ...rules[ruleIndex], [field]: value };
    updated[questionIndex].branching_rules = rules;
    setQuestions(updated);
  };

  const removeBranchingRule = (questionIndex: number, ruleIndex: number) => {
    const updated = [...questions];
    const rules = updated[questionIndex].branching_rules || [];
    updated[questionIndex].branching_rules = rules.filter((_, i) => i !== ruleIndex);
    setQuestions(updated);
  };

  const validateBranchingRules = (): string | null => {
    const validIds = new Set(questions.map(q => q.id));
    
    for (let i = 0; i < questions.length; i++) {
      const rules = questions[i].branching_rules || [];
      for (let j = 0; j < rules.length; j++) {
        const rule = rules[j];
        if (rule.condition_text.trim() && rule.target_question_id.trim()) {
          if (!validIds.has(rule.target_question_id)) {
            return `Question ${i + 1}, Rule ${j + 1}: Target question ID "${rule.target_question_id}" does not exist. Valid IDs: ${Array.from(validIds).join(", ")}`;
          }
        }
      }
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    // Validation
    if (!title.trim()) {
      setError("Survey title is required");
      return;
    }

    const emptyQuestions = questions.filter((q) => !q.text.trim());
    if (emptyQuestions.length > 0) {
      setError("All questions must have text");
      return;
    }

    // Validate branching rules
    const branchingError = validateBranchingRules();
    if (branchingError) {
      setError(branchingError);
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        question_bank: {
          questions: questions.map((q) => {
            // Filter out empty branching rules
            const validRules = (q.branching_rules || []).filter(
              rule => rule.condition_text.trim() && rule.target_question_id.trim()
            );
            
            return {
              id: q.id,
              text: q.text.trim(),
              type: q.type,
              required: q.required,
              ...(validRules.length > 0 && { branching_rules: validRules }),
            };
          }),
        },
      };

      await axios.post("http://127.0.0.1:8000/admin/surveys/create", payload);
      
      setSuccess("Survey created successfully!");
      
      // Redirect to dashboard after a short delay
      setTimeout(() => {
        router.push("/admin/dashboard");
      }, 1500);
    } catch (err: any) {
      setError(err.response?.data?.detail || "Failed to create survey");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      {/* Page Header */}
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-gray-800">Create New Survey</h2>
        <p className="text-gray-500 mt-1">Build your question bank below</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Survey Details Card */}
        <div className="bg-white rounded-2xl shadow-md p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Survey Details</h3>
          
          <div className="space-y-4">
            <div>
              <label htmlFor="title" className="block text-sm font-medium text-gray-700 mb-2">
                Survey Title <span className="text-red-500">*</span>
              </label>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl bg-white text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                placeholder="Enter survey title"
              />
            </div>

            <div>
              <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-2">
                Description
              </label>
              <textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl bg-white text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all resize-none"
                placeholder="Enter survey description (optional)"
              />
            </div>
          </div>
        </div>

        {/* Questions Card */}
        <div className="bg-white rounded-2xl shadow-md p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-gray-800">Questions</h3>
            <span className="text-sm text-gray-500">{questions.length} question(s)</span>
          </div>

          <div className="space-y-4">
            {questions.map((question, index) => (
              <div
                key={index}
                className="border border-gray-100 rounded-xl p-5 bg-gray-50 hover:bg-gray-100/50 transition-colors"
              >
                <div className="flex items-start justify-between mb-4">
                  <span className="inline-flex items-center justify-center w-8 h-8 bg-gradient-to-r from-purple-500 to-pink-500 text-white text-sm font-semibold rounded-lg">
                    {index + 1}
                  </span>
                  {questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeQuestion(index)}
                      className="text-gray-400 hover:text-red-500 transition-colors"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  )}
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Question Text <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={question.text}
                      onChange={(e) => updateQuestion(index, "text", e.target.value)}
                      className="w-full px-4 py-3 border border-gray-300 rounded-xl bg-white text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                      placeholder="Enter your question"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-6">
                    <div className="flex-1 min-w-[200px]">
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Answer Type
                      </label>
                      <select
                        value={question.type}
                        onChange={(e) => updateQuestion(index, "type", e.target.value)}
                        className="w-full px-4 py-3 border border-gray-300 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all cursor-pointer"
                      >
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-3 pt-6">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={question.required}
                          onChange={(e) => updateQuestion(index, "required", e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-purple-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-500"></div>
                        <span className="ml-3 text-sm font-medium text-gray-700">Required</span>
                      </label>
                    </div>
                  </div>

                  {/* AI Branching Rules Section */}
                  <div className="mt-4 pt-4 border-t border-gray-200">
                    <button
                      type="button"
                      onClick={() => toggleBranching(index)}
                      className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-purple-600 transition-colors"
                    >
                      <svg 
                        className={`w-4 h-4 transition-transform ${expandedBranching.has(index) ? 'rotate-90' : ''}`} 
                        fill="none" 
                        stroke="currentColor" 
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      AI Branching Rules (Optional)
                      {(question.branching_rules?.length || 0) > 0 && (
                        <span className="px-2 py-0.5 bg-purple-100 text-purple-600 text-xs rounded-full">
                          {question.branching_rules?.length} rule(s)
                        </span>
                      )}
                    </button>

                    {expandedBranching.has(index) && (
                      <div className="mt-3 space-y-3 pl-6">
                        <p className="text-xs text-gray-500">
                          Define conditions to route users to specific questions based on their answers.
                        </p>

                        {(question.branching_rules || []).map((rule, ruleIndex) => (
                          <div 
                            key={ruleIndex} 
                            className="p-3 bg-white border border-gray-200 rounded-lg space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-gray-500">Rule {ruleIndex + 1}</span>
                              <button
                                type="button"
                                onClick={() => removeBranchingRule(index, ruleIndex)}
                                className="text-gray-400 hover:text-red-500 transition-colors"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">
                                Condition (natural language)
                              </label>
                              <textarea
                                value={rule.condition_text}
                                onChange={(e) => updateBranchingRule(index, ruleIndex, "condition_text", e.target.value)}
                                placeholder="e.g., If age is less than 18, move to q5"
                                rows={2}
                                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-600 mb-1">
                                Target Question ID
                              </label>
                              <select
                                value={rule.target_question_id}
                                onChange={(e) => updateBranchingRule(index, ruleIndex, "target_question_id", e.target.value)}
                                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent cursor-pointer"
                              >
                                <option value="">Select target question...</option>
                                {questions.map((q, qIdx) => (
                                  qIdx !== index && (
                                    <option key={q.id} value={q.id}>
                                      {q.id} - {q.text?.substring(0, 40) || "Question " + (qIdx + 1)}{q.text?.length > 40 ? "..." : ""}
                                    </option>
                                  )
                                ))}
                              </select>
                            </div>
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={() => addBranchingRule(index)}
                          className="flex items-center gap-2 text-sm text-purple-600 hover:text-purple-700 font-medium transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                          </svg>
                          Add Rule
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addQuestion}
            className="w-full mt-4 py-3 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 hover:border-purple-500 hover:text-purple-500 transition-all flex items-center justify-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Question
          </button>
        </div>

        {/* Error/Success Messages */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 flex items-center gap-3">
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            {error}
          </div>
        )}

        {success && (
          <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-green-700 flex items-center gap-3">
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            {success}
          </div>
        )}

        {/* Submit Button */}
        <div className="flex justify-end gap-4">
          <button
            type="button"
            onClick={() => router.push("/admin/dashboard")}
            className="px-6 py-3 text-gray-600 hover:text-gray-800 font-medium rounded-xl hover:bg-gray-100 transition-all"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-8 py-3 bg-gradient-to-r from-purple-500 to-pink-500 text-white font-semibold rounded-xl shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Creating...
              </>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Create Survey
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
