// Hirevoxa Reusable API Client
// Connects to Express backend with environment variable configuration, credentials, and anti-CSRF headers
import { resolveApiBaseUrl, isFrontendPreview, isVercelPreviewHostname } from './apiConfig.js';

let apiConfigError = null;
let API_BASE_URL = '';

export const initApiConfig = () => {
  try {
    const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
    API_BASE_URL = resolveApiBaseUrl(env, hostname);
    apiConfigError = null;
  } catch (err) {
    API_BASE_URL = '';
    apiConfigError = err.message;
    console.error('[Hirevoxa API Configuration Error]', err.message);
  }
};

initApiConfig();

export const getApiConfigurationError = () => apiConfigError;
export const getApiBaseUrl = () => API_BASE_URL;
export { isFrontendPreview, isVercelPreviewHostname };

function getToken() {
  return localStorage.getItem('hirevoxa_token');
}

export async function request(endpoint, options = {}) {
  if (apiConfigError) {
    const configError = new Error(apiConfigError);
    configError.isConfigurationError = true;
    configError.status = 500;
    return Promise.reject(configError);
  }

  const normalizedEndpoint = (API_BASE_URL.endsWith('/api') && endpoint.startsWith('/api/'))
    ? endpoint.slice(4)
    : endpoint;
  const url = `${API_BASE_URL}${normalizedEndpoint}`;
  const token = getToken();

  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    'X-Requested-With': 'XMLHttpRequest',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const timeoutMs = options.timeoutMs || 15000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort());
  }

  try {
    const res = await fetch(url, {
      credentials: 'include',
      ...options,
      headers,
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    const data = await res.json().catch(() => null);

    if (!res.ok) {
      const errorMsg = data?.message || data?.error || `API error ${res.status}: ${res.statusText}`;
      const error = new Error(errorMsg);
      error.status = res.status;
      error.details = data;
      throw error;
    }

    return data;
  } catch (error) {
    clearTimeout(timeoutId);

    if (error.name === 'AbortError') {
      const timeoutError = new Error('Request timed out. The server took too long to respond. Please retry.');
      timeoutError.status = 504;
      timeoutError.isTimeout = true;
      console.error(`[API Client] Request to ${endpoint} timed out after ${timeoutMs}ms.`);
      throw timeoutError;
    }

    if (error.message === 'Failed to fetch') {
      const networkError = new Error('Unable to connect to the Hirevoxa server. Please verify your connection or try again shortly.');
      networkError.status = 0;
      networkError.isNetworkError = true;
      console.error(`[API Client] Request to ${endpoint} failed (network connectivity issue):`, error.message);
      throw networkError;
    }

    console.error(`[API Client] Request to ${endpoint} failed:`, error.message);
    throw error;
  }
}

export const api = {
  // System Health
  getHealth: () => request('/health'),

  // Auth
  login: (credentials) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials)
    }),
  register: (userData) =>
    request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData)
    }),
  demoLogin: (role = 'company') =>
    request('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role })
    }),
  logout: () =>
    request('/auth/logout', {
      method: 'POST'
    }),
  getMe: () => request('/auth/me'),

  // Candidates
  getCandidates: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/candidates${qs}`);
  },
  getCandidateById: (id) => request(`/candidates/${id}`),
  getMyProfile: () => request('/candidates/me'),
  updateMyProfile: (profile) => request('/candidates/me', {
    method: 'PATCH',
    body: JSON.stringify(profile)
  }),
  getMyResume: () => request('/candidates/me/resume'),
  uploadMyResume: (file) => {
    const formData = new FormData();
    formData.append('resume', file);
    return request('/candidates/me/resume', { method: 'POST', body: formData });
  },
  deleteMyResume: (id) => request(`/candidates/me/resume/${id}`, { method: 'DELETE' }),
  downloadResume: async (id) => {
    if (apiConfigError) {
      throw new Error(apiConfigError);
    }
    const res = await fetch(`${API_BASE_URL}/candidates/resume/${id}`, {
      credentials: 'include',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {})
      }
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      const error = new Error(data?.error || `API error ${res.status}`);
      error.status = res.status;
      throw error;
    }
    return res.blob();
  },

  // Jobs
  getJobs: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/jobs${qs}`);
  },
  getJobById: (id) => request(`/jobs/${id}`),
  createJob: (jobData) =>
    request('/jobs', {
      method: 'POST',
      body: JSON.stringify(jobData)
    }),
  updateJob: (id, updates) =>
    request(`/jobs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    }),
  deleteJob: (id) =>
    request(`/jobs/${id}`, {
      method: 'DELETE'
    }),

  // Candidate & Company applications
  getApplications: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/applications${qs}`);
  },
  getApplication: (id) => request(`/applications/${id}`),
  submitApplication: (jobId, payload) => request(`/applications`, {
    method: 'POST',
    body: JSON.stringify({ ...payload, jobId })
  }),
  updateApplicationStatus: (id, payload) => request(`/applications/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  }),
  withdrawApplication: (id, reason) => request(`/applications/${id}/withdraw`, {
    method: 'POST',
    body: JSON.stringify({ reason })
  }),
  addApplicationNote: (id, note) => request(`/applications/${id}/notes`, {
    method: 'POST',
    body: JSON.stringify({ note })
  }),

  // Notifications
  getNotifications: () => request('/notifications'),
  markNotificationRead: (id) => request(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => request('/notifications/read-all', { method: 'PATCH' }),

  // Interviews
  getInterviews: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/interviews${qs}`);
  },
  createInterview: (interviewData) =>
    request('/interviews', {
      method: 'POST',
      body: JSON.stringify(interviewData)
    }),
  updateInterview: (id, updates) =>
    request(`/interviews/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    }),
  deleteInterview: (id) =>
    request(`/interviews/${id}`, {
      method: 'DELETE'
    }),

  // Matching & Recommendations
  getRecommendations: () => request('/matches/recommendations'),
  getJobMatches: (jobId) => request(`/matches/job/${jobId}`),

  // Shortlists
  getShortlists: (userId) => {
    const qs = userId ? `?userId=${userId}` : '';
    return request(`/shortlists${qs}`);
  },
  toggleShortlist: (payload) =>
    request('/shortlists/toggle', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  // Messages
  getMessages: (conversationId) => {
    const qs = conversationId ? `?conversationId=${conversationId}` : '';
    return request(`/messages${qs}`);
  },
  sendMessage: (payload) =>
    request('/messages', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  // Reports & Metrics
  getReportsMetrics: () => request('/reports/metrics'),

  // Phase 4.5: Secure Operations Admin Endpoints
  getAdminSummary: () => request('/admin/summary'),

  getAdminUsers: (params = {}, options = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/admin/users${qs}`, options);
  },
  getAdminUserById: (id) => request(`/admin/users/${id}`),
  updateAdminUserStatus: (id, { status, reason }) =>
    request(`/admin/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason })
    }),
  updateAdminUserRole: (id, { role, adminRole }) =>
    request(`/admin/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role, adminRole })
    }),

  getAdminCompanies: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/admin/companies${qs}`);
  },
  getAdminCompanyById: (id) => request(`/admin/companies/${id}`),
  verifyAdminCompany: (id, { verificationStatus, reason }) =>
    request(`/admin/companies/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ verificationStatus, reason })
    }),

  getAdminJobs: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/admin/jobs${qs}`);
  },
  getAdminJobById: (id) => request(`/admin/jobs/${id}`),
  moderateAdminJob: (id, { moderationStatus, reason }) =>
    request(`/admin/jobs/${id}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify({ moderationStatus, reason })
    }),

  getAdminApplications: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/admin/applications${qs}`);
  },

  getAdminAuditLogs: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/admin/audit-logs${qs}`);
  },

  getAdminSupportTickets: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query.append(k, v);
    });
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request(`/admin/support-tickets${qs}`);
  },
  getAdminSupportTicketById: (id) => request(`/admin/support-tickets/${id}`),
  createAdminSupportTicket: (ticketData) =>
    request('/admin/support-tickets', {
      method: 'POST',
      body: JSON.stringify(ticketData)
    }),
  updateAdminSupportTicket: (id, updates) =>
    request(`/admin/support-tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    }),
  addAdminSupportTicketNote: (id, { note }) =>
    request(`/admin/support-tickets/${id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note })
    }),

  getAdminSettings: () => request('/admin/settings'),
  updateAdminSettings: (settingsData) =>
    request('/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(settingsData)
    }),

  // Team Management & Access Control
  getTeamMembers: () => request('/admin/team'),
  getTeamInvitations: () => request('/admin/team/invitations'),
  inviteTeamMember: (data) =>
    request('/admin/team/invite', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  resendTeamInvitation: (id) =>
    request(`/admin/team/invitations/${id}/resend`, {
      method: 'POST'
    }),
  revokeTeamInvitation: (id) =>
    request(`/admin/team/invitations/${id}`, {
      method: 'DELETE'
    }),
  updateTeamMemberRole: (id, role) =>
    request(`/admin/team/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role })
    }),
  updateTeamMemberStatus: (id, data) =>
    request(`/admin/team/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),
  revokeTeamMember: (id, data) =>
    request(`/admin/team/${id}/revoke`, {
      method: 'POST',
      body: JSON.stringify(data || {})
    }),
  deleteTeamMember: (id) =>
    request(`/admin/team/${id}`, {
      method: 'DELETE'
    }),

  // Email Provider Status & Connectivity
  getEmailStatus: () => request('/admin/email-status'),

  // Super Admin Governance & Multi-Super-Admin Management
  getSuperAdmins: () => request('/admin/super-admins'),
  inviteSuperAdmin: (data) =>
    request('/admin/super-admins/invite', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  resendSuperAdminInvitation: (id) =>
    request(`/admin/super-admins/invitations/${id}/resend`, {
      method: 'POST'
    }),
  revokeSuperAdminInvitation: (id) =>
    request(`/admin/super-admins/invitations/${id}`, {
      method: 'DELETE'
    }),
  revokeSuperAdminAccess: (id, data) =>
    request(`/admin/super-admins/${id}/revoke`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  transferPlatformOwnership: (data) =>
    request('/admin/super-admins/transfer-ownership', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  exportAdminReportCsv: async (type) => {
    if (apiConfigError) {
      throw new Error(apiConfigError);
    }
    const url = `${API_BASE_URL}/admin/reports/export/${type}`;
    const token = getToken();
    const res = await fetch(url, {
      credentials: 'include',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
    if (!res.ok) {
      throw new Error(`Export failed: ${res.statusText}`);
    }
    return res.blob();
  },

  // Monetization & Billing (Phase 5)
  getPricing: () => request('/pricing'),
  getCompanyBilling: () => request('/billing/company'),
  subscribePro: (payload) =>
    request('/billing/subscribe', {
      method: 'POST',
      body: JSON.stringify(payload || { plan: 'pro' })
    }),
  cancelSubscription: () =>
    request('/billing/cancel', {
      method: 'POST'
    }),
  payPlacementFee: (placementFeeId) =>
    request(`/billing/placements/${placementFeeId}/pay`, {
      method: 'POST'
    }),
  getAdminBillingMetrics: () => request('/billing/admin/metrics'),
  adminGenerateInvoice: (payload) =>
    request('/billing/admin/invoices/generate', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  adminWaivePlacementFee: (id, reason) =>
    request(`/billing/admin/placements/${id}/waive`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    }),
  adminDisputePlacementFee: (id, reason) =>
    request(`/billing/admin/placements/${id}/dispute`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    }),
  exportBillingCsv: async () => {
    if (apiConfigError) {
      throw new Error(apiConfigError);
    }
    const url = `${API_BASE_URL}/billing/admin/export`;
    const token = getToken();
    const res = await fetch(url, {
      credentials: 'include',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
    if (!res.ok) {
      throw new Error(`Billing export failed: ${res.statusText}`);
    }
    return res.blob();
  },

  // User Settings & Profile
  getUserSettings: () => request('/users/settings'),
  updateUserSettings: (data) =>
    request('/users/settings', {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),

  // Company Profile
  getMyCompany: () => request('/companies/my-company'),
  updateMyCompany: (data) =>
    request('/companies/my-company', {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),

  // Password Recovery
  forgotPassword: (email) =>
    request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email })
    }),
  resetPassword: (payload) =>
    request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  // Candidate Saved Jobs
  getSavedJobs: () => request('/candidate/saved-jobs'),
  saveJob: (jobId) =>
    request(`/candidate/saved-jobs/${jobId}`, {
      method: 'POST'
    }),
  removeSavedJob: (jobId) =>
    request(`/candidate/saved-jobs/${jobId}`, {
      method: 'DELETE'
    }),

  // Candidate Interview Responses
  respondInterview: (id, payload) =>
    request(`/interviews/${id}/respond`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  // User-Facing Support System
  getSupportTickets: () => request('/support/tickets'),
  createSupportTicket: (payload) =>
    request('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};

export { request as apiRequest };
