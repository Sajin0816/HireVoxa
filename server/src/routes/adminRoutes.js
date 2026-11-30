import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
  requireAdmin,
  requirePermission,
  requirePrimaryOwner,
  PERMISSIONS
} from '../middleware/adminAuthMiddleware.js';
import {
  getAdminSummary,
  getAdminUsers,
  getAdminUserById,
  updateUserStatus,
  updateUserRole,
  getAdminCompanies,
  getAdminCompanyById,
  verifyCompany,
  getAdminJobs,
  getAdminJobById,
  moderateJob,
  getAdminApplications,
  interveneApplication,
  getAdminAuditLogs,
  getAdminSupportTickets,
  getAdminSupportTicketById,
  createAdminSupportTicket,
  updateAdminSupportTicket,
  addSupportTicketNote,
  getAdminSettings,
  updateAdminSettings,
  exportReportCsv,
  inviteTeamMember,
  listTeamMembers,
  listTeamInvitations,
  resendTeamInvitation,
  revokeTeamInvitation,
  updateTeamMemberRole,
  updateTeamMemberStatus,
  revokeTeamMemberAccess,
  getEmailStatus,
  getAdminCandidates,
  getAdminCandidateById,
  getAdminInterviews,
  getAdminInterviewById,
  getEmailMonitoring,
  createApprovalRequest,
  listApprovalRequests,
  getApprovalRequestById,
  decideApprovalRequest,
  getSuperAdminActivityDashboard
} from '../controllers/adminController.js';
import {
  listSuperAdmins,
  inviteSuperAdmin,
  resendSuperAdminInvitation,
  revokeSuperAdminInvitation,
  revokeSuperAdminAccess,
  transferPlatformOwnership
} from '../controllers/superAdminController.js';
import {
  validateInvitation,
  acceptInvitation
} from '../controllers/authController.js';
import {
  invitationValidateRateLimiter,
  invitationAcceptRateLimiter
} from '../middleware/rateLimiter.js';

const router = express.Router();

// Public rate-limited invitation validation & acceptance endpoints (no auth required)
router.post('/invitations/validate', invitationValidateRateLimiter, validateInvitation);
router.post('/invitations/accept', invitationAcceptRateLimiter, acceptInvitation);

// Apply auth protection & live admin database verification to all protected admin routes
router.use(protect, requireAdmin);

// Super Admin Governance & Multi-Super-Admin Management (PRIMARY OWNER ONLY)
router.get('/super-admins', requirePrimaryOwner, listSuperAdmins);
router.post('/super-admins/invite', requirePrimaryOwner, inviteSuperAdmin);
router.post('/super-admins/invitations/:id/resend', requirePrimaryOwner, resendSuperAdminInvitation);
router.delete('/super-admins/invitations/:id', requirePrimaryOwner, revokeSuperAdminInvitation);
router.post('/super-admins/:id/revoke', requirePrimaryOwner, revokeSuperAdminAccess);
router.post('/super-admins/transfer-ownership', requirePrimaryOwner, transferPlatformOwnership);

// Overview Dashboard
router.get('/summary', requirePermission(PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS), getAdminSummary);

// Team Management & Cryptographic Invitations (CRITICAL MODULE)
router.get('/invitations', requirePermission(PERMISSIONS.MANAGE_TEAM), listTeamInvitations);
router.post('/invitations', requirePermission(PERMISSIONS.INVITE_ADMIN), inviteTeamMember);
router.post('/invitations/:id/revoke', requirePermission(PERMISSIONS.REVOKE_ADMIN), revokeTeamInvitation);
router.post('/invitations/:id/replace', requirePermission(PERMISSIONS.INVITE_ADMIN), resendTeamInvitation);

router.get('/team', requirePermission(PERMISSIONS.MANAGE_TEAM), listTeamMembers);
router.get('/team/invitations', requirePermission(PERMISSIONS.MANAGE_TEAM), listTeamInvitations);
router.post('/team/invite', requirePermission(PERMISSIONS.INVITE_ADMIN), inviteTeamMember);
router.post('/team/invitations/:id/resend', requirePermission(PERMISSIONS.INVITE_ADMIN), resendTeamInvitation);
router.delete('/team/invitations/:id', requirePermission(PERMISSIONS.REVOKE_ADMIN), revokeTeamInvitation);
router.patch('/team/:id/role', requirePermission(PERMISSIONS.CHANGE_ADMIN_ROLES), updateTeamMemberRole);
router.patch('/team/:id/status', requirePermission(PERMISSIONS.REVOKE_ADMIN), updateTeamMemberStatus);
router.post('/team/:id/revoke', requirePermission(PERMISSIONS.REVOKE_ADMIN), revokeTeamMemberAccess);
router.delete('/team/:id', requirePermission(PERMISSIONS.REVOKE_ADMIN), revokeTeamMemberAccess);

// Email Provider Connectivity & Configuration Health Check
router.get('/email-status', requirePermission(PERMISSIONS.VIEW_SETTINGS), getEmailStatus);

// Super Admin Approval Center & Governance Workflow (CRITICAL GOVERNANCE MODULE)
router.post('/approval-requests', createApprovalRequest);
router.get('/approval-requests', listApprovalRequests);
router.get('/approval-requests/:id', getApprovalRequestById);
router.patch('/approval-requests/:id/decide', requirePermission(PERMISSIONS.MANAGE_TEAM), decideApprovalRequest);
router.get('/governance/activity', requirePermission(PERMISSIONS.MANAGE_TEAM), getSuperAdminActivityDashboard);

// Generic User Management (Platform users: employers & candidates)
router.get('/users', getAdminUsers);
router.get('/users/:id', getAdminUserById);
router.patch('/users/:id/status', requirePermission(PERMISSIONS.MANAGE_EMPLOYERS), updateUserStatus);
router.patch('/users/:id/role', requirePermission(PERMISSIONS.MANAGE_SETTINGS), updateUserRole);

// Candidate Management (Stage 4 Scope C: Pagination capped at 100, filtering, role redaction)
router.get('/candidates', requirePermission(PERMISSIONS.VIEW_CANDIDATES, PERMISSIONS.MANAGE_CANDIDATES), getAdminCandidates);
router.get('/candidates/:id', requirePermission(PERMISSIONS.VIEW_CANDIDATES, PERMISSIONS.MANAGE_CANDIDATES), getAdminCandidateById);

// Company Management & Verification
router.get('/companies', requirePermission(PERMISSIONS.VIEW_EMPLOYERS, PERMISSIONS.MANAGE_EMPLOYERS), getAdminCompanies);
router.get('/companies/:id', requirePermission(PERMISSIONS.VIEW_EMPLOYERS, PERMISSIONS.MANAGE_EMPLOYERS), getAdminCompanyById);
router.patch('/companies/:id/verify', requirePermission(PERMISSIONS.MANAGE_EMPLOYERS), verifyCompany);

// Job Moderation
router.get('/jobs', requirePermission(PERMISSIONS.VIEW_JOBS, PERMISSIONS.MANAGE_JOBS), getAdminJobs);
router.get('/jobs/:id', requirePermission(PERMISSIONS.VIEW_JOBS, PERMISSIONS.MANAGE_JOBS), getAdminJobById);
router.patch('/jobs/:id/moderate', requirePermission(PERMISSIONS.MANAGE_JOBS), moderateJob);

// Application & Hiring Workflow Oversight
router.get('/applications', requirePermission(PERMISSIONS.VIEW_APPLICATIONS, PERMISSIONS.MANAGE_APPLICATIONS), getAdminApplications);
router.patch('/applications/:id/intervene', requirePermission(PERMISSIONS.MANAGE_APPLICATIONS), interveneApplication);

// Interview Oversight (Stage 4 Scope D: Read-only oversight, pagination, filters)
router.get('/interviews', requirePermission(PERMISSIONS.VIEW_INTERVIEWS), getAdminInterviews);
router.get('/interviews/:id', requirePermission(PERMISSIONS.VIEW_INTERVIEWS), getAdminInterviewById);

// Email & Notification Monitoring (Stage 4 Scope E: Honest delivery tracking)
router.get('/email-monitoring', requirePermission(PERMISSIONS.VIEW_EMAIL_MONITORING, PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS), getEmailMonitoring);

// Audit Logs (Append-only, strictly read-only through API)
router.get('/audit-logs', requirePermission(PERMISSIONS.VIEW_AUDIT_LOGS), getAdminAuditLogs);

// Support & Issue Management
router.get('/support-tickets', requirePermission(PERMISSIONS.VIEW_SUPPORT_TICKETS), getAdminSupportTickets);
router.get('/support-tickets/:id', requirePermission(PERMISSIONS.VIEW_SUPPORT_TICKETS), getAdminSupportTicketById);
router.post('/support-tickets', requirePermission(PERMISSIONS.HANDLE_SUPPORT_TICKETS), createAdminSupportTicket);
router.patch('/support-tickets/:id', requirePermission(PERMISSIONS.HANDLE_SUPPORT_TICKETS), updateAdminSupportTicket);
router.post('/support-tickets/:id/notes', requirePermission(PERMISSIONS.HANDLE_SUPPORT_TICKETS), addSupportTicketNote);

// Platform Settings
router.get('/settings', requirePermission(PERMISSIONS.VIEW_SETTINGS), getAdminSettings);
router.patch('/settings', requirePermission(PERMISSIONS.MANAGE_SETTINGS), updateAdminSettings);

// Reports & Data Exports
router.get('/reports/export/:type', requirePermission(PERMISSIONS.EXPORT_REPORTS), exportReportCsv);

export default router;
