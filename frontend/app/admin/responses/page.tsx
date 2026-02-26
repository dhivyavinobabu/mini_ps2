"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import axios from "axios";

interface SurveyListItem {
  id: number;
  title: string;
  description: string | null;
  question_count: number;
  response_count: number;
}

interface QuestionColumn {
  id: string;
  text: string;
  type: string;
}

interface TabularResponseRow {
  id: number;
  started_at: string | null;
  completed_at: string | null;
  duration: string | null;
  status: "Completed" | "In Progress" | "Abandoned";
  answers: Record<string, string>;
}

interface TabularResponsesData {
  survey_id: number;
  survey_title: string;
  survey_description: string | null;
  questions: QuestionColumn[];
  responses: TabularResponseRow[];
}

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

function ResponsesContent() {
  const searchParams = useSearchParams();
  const [surveys, setSurveys] = useState<SurveyListItem[]>([]);
  const [selectedSurveyId, setSelectedSurveyId] = useState<number | null>(null);
  const [responseData, setResponseData] = useState<TabularResponsesData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingResponses, setIsLoadingResponses] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  
  // Search and pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;
  
  // Toast notifications
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  useEffect(() => {
    fetchSurveys();
  }, []);

  useEffect(() => {
    const surveyParam = searchParams.get("survey");
    if (surveyParam) {
      const surveyId = parseInt(surveyParam);
      if (!isNaN(surveyId)) {
        setSelectedSurveyId(surveyId);
        fetchSurveyResponses(surveyId);
      }
    }
  }, [searchParams]);

  // Filter responses based on search
  const filteredResponses = useMemo(() => {
    if (!responseData?.responses || !searchQuery.trim()) {
      return responseData?.responses || [];
    }
    const query = searchQuery.toLowerCase();
    return responseData.responses.filter(r => {
      // Search in response ID
      if (r.id.toString().includes(query)) return true;
      // Search in answers
      for (const answer of Object.values(r.answers)) {
        if (answer?.toLowerCase().includes(query)) return true;
      }
      return false;
    });
  }, [responseData?.responses, searchQuery]);

  // Paginated responses
  const paginatedResponses = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredResponses.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredResponses, currentPage]);

  const totalPages = Math.ceil(filteredResponses.length / itemsPerPage);

  // Reset page on search
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const fetchSurveys = async () => {
    try {
      const res = await axios.get("http://127.0.0.1:8000/admin/surveys");
      setSurveys(res.data);
    } catch (error) {
      console.error("Failed to fetch surveys:", error);
      showToast("Failed to load surveys", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchSurveyResponses = async (surveyId: number) => {
    setIsLoadingResponses(true);
    setSearchQuery("");
    setCurrentPage(1);
    try {
      const res = await axios.get(`http://127.0.0.1:8000/admin/survey-responses/${surveyId}`);
      setResponseData(res.data);
    } catch (error) {
      console.error("Failed to fetch survey responses:", error);
      showToast("Failed to load responses", "error");
    } finally {
      setIsLoadingResponses(false);
    }
  };

  const handleSurveySelect = (surveyId: number) => {
    setSelectedSurveyId(surveyId);
    fetchSurveyResponses(surveyId);
  };

  const handleDeleteResponse = async (responseId: number) => {
    if (deletingId) return;
    
    setDeletingId(responseId);
    try {
      await axios.delete(`http://127.0.0.1:8000/admin/response/${responseId}`);
      // Remove from local state
      if (responseData) {
        setResponseData({
          ...responseData,
          responses: responseData.responses.filter(r => r.id !== responseId)
        });
      }
      showToast("Response deleted successfully", "success");
    } catch (error) {
      console.error("Failed to delete response:", error);
      showToast("Failed to delete response", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCSV = async () => {
    if (!selectedSurveyId || isExporting) return;
    
    setIsExporting(true);
    try {
      const response = await axios.get(
        `http://127.0.0.1:8000/admin/survey-responses/${selectedSurveyId}/export`,
        { responseType: "blob" }
      );
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      
      const contentDisposition = response.headers["content-disposition"];
      let filename = "responses.csv";
      if (contentDisposition) {
        const match = contentDisposition.match(/filename="?(.+)"?/);
        if (match) filename = match[1].replace(/"/g, "");
      }
      
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
      showToast("CSV exported successfully!", "success");
    } catch (error) {
      console.error("Failed to export CSV:", error);
      showToast("Failed to export CSV", "error");
    } finally {
      setIsExporting(false);
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "-";
    try {
      return new Date(dateString).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return "-";
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-purple-200 border-t-purple-500"></div>
          <p className="text-gray-500 font-medium">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`px-5 py-3 rounded-xl shadow-lg text-white font-medium animate-in slide-in-from-right duration-300 flex items-center gap-3 ${
              toast.type === "success" ? "bg-green-500" :
              toast.type === "error" ? "bg-red-500" : "bg-blue-500"
            }`}
          >
            {toast.type === "success" && (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            )}
            {toast.type === "error" && (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            )}
            {toast.message}
          </div>
        ))}
      </div>

      {/* Page Header */}
      <div>
        <h2 className="text-2xl font-bold text-gray-800">Response Data Grid</h2>
        <p className="text-gray-500 mt-1">View and manage survey responses in tabular format</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Survey Selector Sidebar */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-2xl shadow-md p-4 sticky top-4">
            <h3 className="text-sm font-semibold text-gray-600 uppercase tracking-wider mb-4">
              Select Survey
            </h3>
            <div className="space-y-2 max-h-[calc(100vh-200px)] overflow-y-auto">
              {surveys.length === 0 ? (
                <p className="text-gray-500 text-sm py-4 text-center">No surveys available</p>
              ) : (
                surveys.map((survey) => (
                  <button
                    key={survey.id}
                    onClick={() => handleSurveySelect(survey.id)}
                    className={`w-full text-left p-3 rounded-xl transition-all ${
                      selectedSurveyId === survey.id
                        ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-md"
                        : "bg-gray-50 hover:bg-gray-100 text-gray-700"
                    }`}
                  >
                    <p className="font-medium truncate text-sm">{survey.title}</p>
                    <p className={`text-xs mt-1 ${selectedSurveyId === survey.id ? "text-white/80" : "text-gray-500"}`}>
                      {survey.response_count} responses • {survey.question_count} questions
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Data Grid Panel */}
        <div className="lg:col-span-4">
          {!selectedSurveyId ? (
            <div className="bg-white rounded-2xl shadow-md p-16 text-center">
              <div className="w-20 h-20 mx-auto bg-gray-100 rounded-2xl flex items-center justify-center mb-4">
                <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </div>
              <p className="text-gray-600 text-lg font-medium">Select a survey to view responses</p>
              <p className="text-gray-400 text-sm mt-1">Choose from the sidebar to load the data grid</p>
            </div>
          ) : isLoadingResponses ? (
            <div className="bg-white rounded-2xl shadow-md p-16 flex items-center justify-center">
              <div className="flex flex-col items-center gap-4">
                <div className="animate-spin rounded-full h-12 w-12 border-4 border-purple-200 border-t-purple-500"></div>
                <p className="text-gray-500 font-medium">Loading responses...</p>
              </div>
            </div>
          ) : responseData ? (
            <div className="bg-white rounded-2xl shadow-md overflow-hidden">
              {/* Header */}
              <div className="p-5 border-b border-gray-100">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-800">{responseData.survey_title}</h3>
                    <p className="text-sm text-gray-500 mt-0.5">
                      {filteredResponses.length} {filteredResponses.length === 1 ? "response" : "responses"}
                      {searchQuery && ` matching "${searchQuery}"`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {/* Search */}
                    <div className="relative">
                      <svg 
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" 
                        fill="none" 
                        stroke="currentColor" 
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                      <input
                        type="text"
                        placeholder="Search responses..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9 pr-4 py-2 w-48 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                      />
                    </div>
                    {/* Export CSV */}
                    <button
                      onClick={handleExportCSV}
                      disabled={isExporting || filteredResponses.length === 0}
                      className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-green-500 to-emerald-600 text-white text-sm font-medium rounded-lg shadow-sm hover:shadow transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isExporting ? (
                        <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></div>
                      ) : (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      )}
                      Export CSV
                    </button>
                  </div>
                </div>
              </div>

              {/* Data Grid */}
              {filteredResponses.length === 0 ? (
                <div className="p-16 text-center">
                  <div className="w-16 h-16 mx-auto bg-gray-100 rounded-full flex items-center justify-center mb-4">
                    <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                    </svg>
                  </div>
                  <p className="text-gray-600 font-medium">
                    {searchQuery ? "No matching responses" : "No responses available"}
                  </p>
                  <p className="text-gray-400 text-sm mt-1">
                    {searchQuery ? "Try a different search term" : "Responses will appear when users complete the survey"}
                  </p>
                </div>
              ) : (
                <>
                  {/* Scrollable Table Container */}
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-max">
                      {/* Sticky Header */}
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-gray-50 border-b border-gray-200">
                          <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50">
                            ID
                          </th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50">
                            Status
                          </th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50">
                            Started At
                          </th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50">
                            Completed At
                          </th>
                          <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50">
                            Duration
                          </th>
                          {/* Dynamic Question Columns */}
                          {responseData.questions.map((question) => (
                            <th 
                              key={question.id} 
                              className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 max-w-[200px]"
                              title={question.text}
                            >
                              <span className="block truncate">{question.text}</span>
                            </th>
                          ))}
                          <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap bg-gray-50 sticky right-0 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.1)]">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {paginatedResponses.map((response, index) => (
                          <tr 
                            key={response.id}
                            className={`hover:bg-purple-50/50 transition-colors ${
                              index % 2 === 0 ? "bg-white" : "bg-gray-50/50"
                            }`}
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-semibold bg-purple-100 text-purple-700">
                                #{response.id}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {response.status === "Completed" ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">
                                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                  </svg>
                                  Completed
                                </span>
                              ) : response.status === "In Progress" ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-yellow-100 text-yellow-700">
                                  <span className="w-1.5 h-1.5 bg-yellow-500 rounded-full animate-pulse"></span>
                                  In Progress
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600">
                                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                                  </svg>
                                  Abandoned
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-sm text-gray-600 whitespace-nowrap">
                              {formatDate(response.started_at)}
                            </td>
                            <td className="py-3 px-4 text-sm text-gray-600 whitespace-nowrap">
                              {formatDate(response.completed_at)}
                            </td>
                            <td className="py-3 px-4 text-sm text-gray-600 whitespace-nowrap">
                              {response.duration || "-"}
                            </td>
                            {/* Dynamic Answer Cells */}
                            {responseData.questions.map((question) => (
                              <td 
                                key={question.id} 
                                className="py-3 px-4 text-sm text-gray-800 max-w-[200px]"
                                title={response.answers[question.id] || "-"}
                              >
                                <span className="block truncate">
                                  {response.answers[question.id] || (
                                    <span className="text-gray-400">-</span>
                                  )}
                                </span>
                              </td>
                            ))}
                            <td className="py-3 px-4 whitespace-nowrap sticky right-0 bg-inherit shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)]">
                              <button
                                onClick={() => handleDeleteResponse(response.id)}
                                disabled={deletingId === response.id}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-gradient-to-r from-red-500 to-red-600 rounded-md hover:from-red-600 hover:to-red-700 shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {deletingId === response.id ? (
                                  <div className="animate-spin rounded-full h-3 w-3 border-2 border-white border-t-transparent"></div>
                                ) : (
                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                )}
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {totalPages > 1 && (
                    <div className="px-5 py-4 border-t border-gray-100 flex items-center justify-between">
                      <p className="text-sm text-gray-500">
                        Showing {((currentPage - 1) * itemsPerPage) + 1} to {Math.min(currentPage * itemsPerPage, filteredResponses.length)} of {filteredResponses.length}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                          disabled={currentPage === 1}
                          className="px-3 py-1.5 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          Previous
                        </button>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                            let pageNum: number;
                            if (totalPages <= 5) {
                              pageNum = i + 1;
                            } else if (currentPage <= 3) {
                              pageNum = i + 1;
                            } else if (currentPage >= totalPages - 2) {
                              pageNum = totalPages - 4 + i;
                            } else {
                              pageNum = currentPage - 2 + i;
                            }
                            return (
                              <button
                                key={pageNum}
                                onClick={() => setCurrentPage(pageNum)}
                                className={`w-8 h-8 text-sm font-medium rounded-lg transition-colors ${
                                  currentPage === pageNum
                                    ? "bg-purple-500 text-white"
                                    : "text-gray-600 hover:bg-gray-100"
                                }`}
                              >
                                {pageNum}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                          disabled={currentPage === totalPages}
                          className="px-3 py-1.5 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function AdminResponses() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-purple-200 border-t-purple-500"></div>
          <p className="text-gray-500 font-medium">Loading...</p>
        </div>
      </div>
    }>
      <ResponsesContent />
    </Suspense>
  );
}
