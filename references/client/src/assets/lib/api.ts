import { apiRequest } from "./queryClient";

const UPLOAD_AUDIO_TIMEOUT_MS = 15 * 60 * 1000;
const TRANSCRIBE_TIMEOUT_MS = 10 * 60 * 1000;

export const api = {
  // User API
  deleteUser: (id: number) => apiRequest("DELETE", `/api/users/${id}`),
  updateUserStatus: (userId: number, payload: { status: "active" | "disabled" }) =>
    apiRequest("PUT", `/api/users/${userId}/status`, payload),
  getUsers: () => `/api/users`,
  me: () => `/api/user`,
  login: (data: any) => apiRequest("POST", "/api/login", data),
  register: (data: any) => apiRequest("POST", "/api/register", data),
  logout: (token?: string | null) => apiRequest("POST", "/api/logout", undefined, token),
  changePassword: (data: { oldPassword: string; newPassword: string }) =>
    apiRequest("POST", "/api/password/change", {
      current_password: data.oldPassword,
      password: data.newPassword,
      password_confirmation: data.newPassword,
    }),
  forgotPassword: (data: { email: string }) =>
    apiRequest("POST", "/api/forgot-password", data),
  resetPassword: (data: { token: string; email: string; password: string }) =>
    apiRequest("POST", "/api/reset-password", {
      token: data.token,
      email: data.email,
      password: data.password,
      password_confirmation: data.password,
    }),

  // Progress API
  getStats: () => `/api/user/stats`,
  getHomeVisits: () => `/api/user/home-visits`,
  getAdminHomeVisits: () => `/api/admin/home-visits`,
  getAdminHomeVisitsByUser: (userId: number) => `/api/admin/home-visits/${userId}`,
  getAiApiKeys: () => `/api/admin/ai-api-keys`,
  addAiApiKey: (provider: string, key: string) =>
    apiRequest("POST", `/api/admin/ai-api-keys/${provider}`, { key }),
  deleteAiApiKey: (provider: string, id: string) =>
    apiRequest("DELETE", `/api/admin/ai-api-keys/${provider}/${id}`),
  getAiApiModels: (provider: string) => `/api/admin/ai-api-keys/${provider}/models`,
  saveAiApiModel: (provider: string, model: string) =>
    apiRequest("PUT", `/api/admin/ai-api-keys/${provider}/model`, { model }),
  testAiApiModel: (provider: string, payload: { model: string; text: string }) =>
    apiRequest("POST", `/api/admin/ai-api-keys/${provider}/test`, payload),

  // Google Classroom API
  getGoogleClassroomStatus: () => `/api/google-classroom/status`,
  connectGoogleClassroom: () => apiRequest("POST", `/api/google-classroom/connect`),
  disconnectGoogleClassroom: () => apiRequest("DELETE", `/api/google-classroom/disconnect`),
  getGoogleClassroomCourses: () => `/api/google-classroom/courses`,
  getGoogleClassroomCourseWork: (courseId: string | number) =>
    `/api/google-classroom/courses/${courseId}/coursework`,
  getGoogleClassroomSubmissions: (courseId: string | number, courseWorkId: string | number) =>
    `/api/google-classroom/courses/${courseId}/coursework/${courseWorkId}/submissions`,
  syncGoogleClassroom: () => apiRequest("POST", `/api/google-classroom/sync`),

  // Notifications API
  getNotifications: () => `/api/notifications`,
  markNotificationAsRead: (id: number) => apiRequest("PATCH", `/api/notifications/${id}/read`),
  markAllNotificationsAsRead: () => apiRequest("PATCH", `/api/notifications/read-all`),

  //Exam API
  getReadingList: () => '/api/exam/list/reading',
  getListeningList: () => '/api/exam/list/listening',
  getReadingPartList: (id: number) => `/api/exam/list/part/reading/${id}`,
  getListeningPartList: (id: number) => `/api/exam/list/part/listening/${id}`,
  // API to get exam list to show exam list in home page
  getReadingPartListByType: () => `/api/exam/list/part/reading`,
  getListeningPartListByType: () => `/api/exam/list/part/listening`,
  getWritingPartListByType: () => `/api/exam/list/part/writing`,
  getSpeakingPartListByType: () => `/api/exam/list/part/speaking`,
  createReadingTest: (payload: any) => apiRequest("POST", `/api/exam/new/reading`, payload),
  generateAiReadingTest: (payload: {
    topic: string;
    generation_mode: "ai_passage" | "questions_only";
    passage?: string;
    part_number: number;
    start_question_number: number;
    types: string[];
    word_count?: number;
    paragraph_count?: number;
    difficulty: "easy" | "medium" | "hard";
    question_counts: Record<string, number>;
  }) => apiRequest("POST", `/api/ai/reading/generate`, payload, undefined, { timeoutMs: 180000 }),
  importAiReadingDocx: (payload: { question_document: string; answer_key_document: string }) =>
    apiRequest("POST", `/api/ai/reading/import-docx`, payload, undefined, { timeoutMs: 180000 }),
  createListeningTest: (payload: any) => apiRequest("POST", `/api/exam/new/listening`, payload),
  createWritingTest: (payload: any) => apiRequest("POST", `/api/exam/new/writing`, payload),
  createSpeakingTest: (payload: any) => apiRequest("POST", `/api/exam/new/speaking`, payload),
  createFullReadingTest: (payload: { title: string; backgroundImageURL: string; part_ids: number[] }) =>
    apiRequest("POST", `/api/full-tests/reading`, payload),
  createFullListeningTest: (payload: { title: string; backgroundImageURL: string; part_ids: number[] }) =>
    apiRequest("POST", `/api/full-tests/listening`, payload),
  getFullReadingTests: () => `/api/full-tests/reading`,
  getFullListeningTests: () => `/api/full-tests/listening`,
  getSpeakingDefaultImage: () => `/api/settings/speaking-default-image`,
  getFullTestDefaultImage: (type: "Reading" | "Listening") => `/api/settings/full-test-default-image?type=${encodeURIComponent(type)}`,
  setFullTestDefaultImage: (payload: { type: "Reading" | "Listening" | "Speaking"; value: string }) =>
    apiRequest("PUT", `/api/settings/full-test-default-image`, payload),
  getHomeSettings: () => `/api/settings/home`,
  updateHomeSettings: (payload: { backgroundImageUrl: string; sidebarLabels: string[] }) =>
    apiRequest("PUT", `/api/settings/home`, payload),
  getFullTestBackgroundImages: () => `/api/full-test-background-images`,
  createFullTestBackgroundImage: (payload: { name: string; url: string }) =>
    apiRequest("POST", `/api/full-test-background-images`, payload),
  deleteFullTestBackgroundImage: (id: number) =>
    apiRequest("DELETE", `/api/full-test-background-images/${id}`),
  getPartsOfFullTest: (id: number) => `/api/full-tests/${id}/parts`,
  // API for Full Test List Page
  getFullTests: () => `/api/full-tests`,
  deleteFullTest: (id: number) => apiRequest("DELETE", `/api/full-tests/${id}`),
  // Post API
  getPosts: () => '/api/posts',
  createPost: (payload: { title: string; description: string; cover_image_url?: string | null; type: 'rl' | 'ws' | 'reading' | 'listening' | 'writing' | 'speaking'; content: string; audio_url?: string | null }) =>
    apiRequest("POST", "/api/posts", payload),
  getPostDetail: (id: number) => apiRequest("GET", `/api/posts/${id}`),
  updatePost: (id: number, payload: any) => apiRequest("PUT", `/api/posts/${id}`, payload),
  createFullTest: (payload: any) => apiRequest("POST", `/api/exam/new`, payload),
  deleteExam: (id: number) => apiRequest("DELETE", `/api/exam/delete/${id}`),
  deletePost: (id: number) => apiRequest("DELETE", `/api/posts/${id}`),

  getListeningPartDetail: (id: number | string) => apiRequest("GET", `/api/section/${id}`),
  // updateListeningPart: (id: number | string, payload: any) => apiRequest("PUT", `/api/exam/update/part/listening/${id}`, payload),

  getReadingPartDetail: (id: number | string) => apiRequest("GET", `/api/section/${id}`),
  // updateReadingPart: (id: number | string, payload: any) => apiRequest("PUT", `/api/exam/update/part/reading/${id}`, payload),

  getReadingWritingDetail: (id: number | string) => apiRequest("GET", `/api/section/${id}`),

  // Sử dụng PUT để cập nhật một section cụ thể, giữ nguyên ID của section
  updateReadingPart: (id: number | string, payload: any) => apiRequest("PUT", `/api/sections/update/${id}`, payload),
  updateListeningPart: (id: number | string, payload: any) => apiRequest("PUT", `/api/sections/update/${id}`, payload),
  updateWritingPart: (id: number | string, payload: any) => apiRequest("PUT", `/api/sections/update/${id}`, payload),

  updateTest: async (id: number | string, type: string, payload: any) => {
    // Hàm này cũng sẽ trỏ đến endpoint update chung.
    // Backend sẽ xử lý việc cập nhật dựa trên payload.
    return apiRequest("PUT", `/api/sections/update/${id}`, payload);
  },

  // query last result
  getLastResultUrl: (sectionId: number) => `/api/user/last-result?sectionID=${sectionId}`,
  getLastResult: (sectionId: number) => apiRequest("GET", `/api/user/last-result?sectionID=${sectionId}`),
  getSectionResultsSummary: (sectionIds: number[]) =>
    apiRequest("GET", `/api/user/section-results-summary?sectionIDs=${encodeURIComponent(sectionIds.join(","))}`),
  getResultHistory: (sectionId: number) => apiRequest("GET", `/api/user/results?sectionID=${sectionId}`),
  getLatestFullTestResult: (fullTestId: number) =>
    apiRequest("GET", `/api/user/last-full-test-result?full_test_id=${fullTestId}`),
  getFullTestResultHistory: (fullTestId: number) =>
    apiRequest("GET", `/api/user/full-test-results?full_test_id=${fullTestId}`),

  // Feedback API
  submitFeedback: (payload: { content: string; context: any }) =>
    apiRequest("POST", "/api/feedback", payload),

  getFeedbacks: () => apiRequest("GET", "/api/feedback"),

  updateFeedbackStatus: (id: number, status: 'new' | 'read' | 'resolved') =>
    apiRequest("PUT", `/api/feedback/${id}/status`, { status }),

  deleteFeedback: (id: number) =>
    apiRequest("DELETE", `/api/feedback/${id}`),

  // Upload API
  uploadAudio: (formData: FormData) =>
    apiRequest("POST", "/api/upload/audio", formData, undefined, { timeoutMs: UPLOAD_AUDIO_TIMEOUT_MS }),
  transcribeUploadedAudio: (payload: { url: string }) =>
    apiRequest("POST", "/api/upload/audio/transcribe", payload, undefined, { timeoutMs: TRANSCRIBE_TIMEOUT_MS }),
  deleteUploadedAudio: (url: string) => apiRequest("DELETE", "/api/upload/audio", { url }),
  uploadImage: (formData: FormData) => apiRequest("POST", "/api/upload/image", formData),
};
