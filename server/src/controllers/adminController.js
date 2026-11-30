import crypto from 'crypto';
import { getDbMode, isDemoModeAllowed, getDbName } from '../config/db.js';
import { User } from '../models/User.js';
import { Company } from '../models/Company.js';
import { Job } from '../models/Job.js';
import { Candidate } from '../models/Candidate.js';
import { Application } from '../models/Application.js';
import { Interview } from '../models/Interview.js';
import { AuditLog } from '../models/AuditLog.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { AdminSetting } from '../models/AdminSetting.js';
import { AdminInvitation } from '../models/AdminInvitation.js';
import { ApprovalRequest } from '../models/ApprovalRequest.js';
import { inMemoryStore } from '../services/inMemoryStore.js';
import { notifySuperAdmin } from '../services/adminGovernanceService.js';
import { safeRegex } from '../utils/securityUtils.js';
import {
  ADMIN_ROLES,
  PERMISSIONS,
  normalizeAdminRole,
  hasPermission,
  redactSensitiveFields,
  SUPER_ADMIN_MONGO_CRITERIA,
  isSuperAdminUser,
  isPrimaryOwnerUser
} from '../config/permissions.js';
import { resolveFrontendBaseUrl, isEmailConfigured, getEmailProviderStatus } from '../config/email.js';
import { sendAdminInvitationEmail, verifyEmailProviderConnection } from '../services/emailService.js';

// Helper to record audit logs in append-only manner
export async function recordAudit(req, {
  action,
  targetType,
  targetId,
  outcome = 'SUCCESS',
  reason = '',
  previousValue = null,
  newValue = null,
  approvalRequestId = '',
  approvingSuperAdmin = '',
  metadata = {}
}) {
  try {
    const actorId = req?.user ? (req.user._id || req.user.id) : 'system';
    const actorEmail = req?.user ? req.user.email : 'system@gitnexus.internal';
    const actorRole = req?.user ? (req.user.adminRole || req.user.role) : 'system';
    const ipAddress = req?.ip || req?.connection?.remoteAddress || '127.0.0.1';
    const userAgent = req?.headers ? (req.headers['user-agent'] || '') : '';

    const cleanMeta = { ...metadata };
    delete cleanMeta.password;
    delete cleanMeta.token;
    delete cleanMeta.tokenHash;

    const payload = {
      actorId: String(actorId),
      actorEmail: String(actorEmail),
      actorRole: String(actorRole),
      action: String(action),
      targetType: String(targetType || 'System'),
      targetId: String(targetId || ''),
      outcome: String(outcome).toLowerCase(),
      reason: String(reason || ''),
      previousValue: previousValue ? JSON.parse(JSON.stringify(previousValue)) : null,
      newValue: newValue ? JSON.parse(JSON.stringify(newValue)) : null,
      approvalRequestId: String(approvalRequestId || ''),
      approvingSuperAdmin: String(approvingSuperAdmin || ''),
      details: cleanMeta,
      metadata: cleanMeta,
      ipAddress,
      userAgent
    };

    const mode = getDbMode();
    if (mode === 'in-memory-demo') {
      return await inMemoryStore.createAuditLog(payload);
    }

    return await AuditLog.create(payload);
  } catch (err) {
    console.error('Failed to record audit log:', err.message);
    return null;
  }
}

// 1. Overview Dashboard Summary
export async function getAdminSummary(req, res, next) {
  try {
    const mode = getDbMode();
    if (mode === 'in-memory-demo') {
      const summary = await inMemoryStore.getAdminSummary();
      return res.json({ success: true, mode, data: summary });
    }

    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      candidates,
      companies,
      admins,
      totalCompanies,
      verifiedCompanies,
      pendingCompanies,
      totalJobs,
      publishedJobs,
      pendingJobs,
      flaggedJobs,
      totalApps,
      pendingApps,
      totalInterviews,
      totalTickets,
      openTickets,
      totalLogs,
      recentLogs
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'active' }),
      User.countDocuments({ status: 'suspended' }),
      User.countDocuments({ role: 'candidate' }),
      User.countDocuments({ role: 'company' }),
      User.countDocuments({ role: 'admin' }),
      Company.countDocuments(),
      Company.countDocuments({ verificationStatus: 'verified' }),
      Company.countDocuments({ verificationStatus: 'pending' }),
      Job.countDocuments(),
      Job.countDocuments({ status: { $in: ['Open', 'published', 'open'] } }),
      Job.countDocuments({ moderationStatus: 'pending' }),
      Job.countDocuments({ moderationStatus: 'flagged' }),
      Application.countDocuments(),
      Application.countDocuments({ status: { $in: ['submitted', 'under_review'] } }),
      Interview.countDocuments(),
      SupportTicket.countDocuments(),
      SupportTicket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
      AuditLog.countDocuments(),
      AuditLog.find().sort({ createdAt: -1 }).limit(5)
    ]);

    res.json({
      success: true,
      mode,
      data: {
        users: {
          total: totalUsers,
          active: activeUsers,
          suspended: suspendedUsers,
          candidates,
          companies,
          admins
        },
        companies: {
          total: totalCompanies,
          verified: verifiedCompanies,
          pending: pendingCompanies
        },
        jobs: {
          total: totalJobs,
          published: publishedJobs,
          pendingModeration: pendingJobs,
          flagged: flaggedJobs
        },
        applications: {
          total: totalApps,
          pendingReview: pendingApps
        },
        interviews: {
          total: totalInterviews
        },
        supportTickets: {
          total: totalTickets,
          open: openTickets
        },
        auditLogs: {
          total: totalLogs,
          recent: recentLogs
        }
      }
    });
  } catch (error) {
    next(error);
  }
}

// 2. User Management: List Users
export async function getAdminUsers(req, res, next) {
  try {
    const { role, adminRole, status, search } = req.query;

    if (role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Administrative accounts must be queried through Team Management (/api/admin/team).'
      });
    }

    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const result = await inMemoryStore.findAdminUsers({ role, adminRole, status, search, page, limit });
      return res.json({ success: true, mode, ...result });
    }

    const query = {};
    if (role) {
      query.role = role;
    } else {
      query.role = { $ne: 'admin' };
    }
    if (adminRole) query.adminRole = adminRole;
    if (status) query.status = status;
    if (search) {
      const reg = safeRegex(search);
      if (reg) {
        query.$or = [{ name: reg }, { email: reg }, { companyName: reg }];
      }
    }

    const total = await User.countDocuments(query);
    const rawUsers = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const users = rawUsers.map((u) => redactSensitiveFields(u, req.user.adminRole));

    res.json({
      success: true,
      mode,
      users,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1
    });
  } catch (error) {
    next(error);
  }
}

// User Detail
export async function getAdminUserById(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const user = await inMemoryStore.findUserById(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      if (user.role === 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Administrative accounts must be viewed through Team Management.'
        });
      }
      const { password, ...safeUser } = user;
      return res.json({ success: true, mode, user: redactSensitiveFields(safeUser, req.user.adminRole) });
    }

    const user = await User.findById(id).select('-password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Administrative accounts must be viewed through Team Management.'
      });
    }

    res.json({ success: true, mode, user: redactSensitiveFields(user, req.user.adminRole) });
  } catch (error) {
    next(error);
  }
}

// Suspend / Reactivate User
export async function updateUserStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;
    const adminId = req.user._id || req.user.id;

    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Must be active or suspended.' });
    }

    // Safeguard: Cannot suspend own account
    if (id === String(adminId)) {
      return res.status(400).json({ success: false, message: 'Administrators cannot suspend their own account.' });
    }

    const mode = getDbMode();
    let targetUser = null;

    if (mode === 'in-memory-demo') {
      targetUser = await inMemoryStore.findUserById(id);
    } else {
      targetUser = await User.findById(id);
    }

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Safeguard: Administrative accounts must only be managed via Team Management
    if (targetUser.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Administrative accounts cannot be modified through generic user endpoints. Use Team Management.'
      });
    }

    let updatedUser = null;
    if (mode === 'in-memory-demo') {
      updatedUser = await inMemoryStore.updateUserStatus(id, { status, suspendedReason: reason });
    } else {
      targetUser.status = status;
      targetUser.suspendedReason = reason || '';
      targetUser.suspendedAt = status === 'suspended' ? new Date() : null;
      await targetUser.save();
      updatedUser = targetUser.toObject();
      delete updatedUser.password;
    }

    await recordAudit(req, {
      action: status === 'suspended' ? 'USER_SUSPEND' : 'USER_REACTIVATE',
      targetType: 'USER',
      targetId: id,
      outcome: 'SUCCESS',
      metadata: { targetEmail: targetUser.email, reason: reason || '' }
    });

    res.json({
      success: true,
      message: `User account has been ${status === 'suspended' ? 'suspended' : 'reactivated'}.`,
      user: redactSensitiveFields(updatedUser, req.user.adminRole)
    });
  } catch (error) {
    next(error);
  }
}

// Change User Role / Admin Role
export async function updateUserRole(req, res, next) {
  try {
    const { id } = req.params;
    const { role, adminRole } = req.body;

    const mode = getDbMode();
    let targetUser = null;
    if (mode === 'in-memory-demo') {
      targetUser = await inMemoryStore.findUserById(id);
    } else {
      targetUser = await User.findById(id);
    }

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Last owner / Super Admin demotion safeguard
    if (
      isSuperAdminUser(targetUser) &&
      (role !== 'admin' || (adminRole !== undefined && !isSuperAdminUser(role, adminRole)))
    ) {
      let activeOwnerCount = 0;
      if (mode === 'in-memory-demo') {
        activeOwnerCount = (inMemoryStore.users || []).filter(
          (u) => isSuperAdminUser(u) && (u.status || 'active') === 'active'
        ).length;
      } else {
        activeOwnerCount = await User.countDocuments({
          ...SUPER_ADMIN_MONGO_CRITERIA,
          status: 'active'
        });
      }
      if (activeOwnerCount <= 1) {
        return res.status(400).json({ success: false, message: 'Cannot demote the last remaining Platform Owner.' });
      }
    }

    // Safeguard: Generic user role endpoints must refuse to act on admins or assign admin roles
    if (targetUser.role === 'admin' || role === 'admin' || adminRole !== undefined) {
      return res.status(403).json({
        success: false,
        message: 'Administrative accounts cannot be modified through generic user endpoints. Use Team Management.'
      });
    }

    const validRoles = ['candidate', 'company'];
    if (role && !validRoles.includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid role.' });
    }

    let updatedUser = null;
    if (mode === 'in-memory-demo') {
      updatedUser = await inMemoryStore.updateUserAdminRole(id, { role });
    } else {
      if (role) targetUser.role = role;
      await targetUser.save();
      updatedUser = targetUser.toObject();
      delete updatedUser.password;
    }

    await recordAudit(req, {
      action: 'USER_ROLE_CHANGE',
      targetType: 'USER',
      targetId: id,
      outcome: 'SUCCESS',
      metadata: { targetEmail: targetUser.email, newRole: role, newAdminRole: adminRole }
    });

    res.json({
      success: true,
      message: 'User role updated successfully.',
      user: updatedUser
    });
  } catch (error) {
    next(error);
  }
}

// 3. Company Management & Verification
export async function getAdminCompanies(req, res, next) {
  try {
    const { verificationStatus, search } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const result = await inMemoryStore.findAdminCompanies({ verificationStatus, search, page, limit });
      return res.json({ success: true, mode, ...result });
    }

    const query = {};
    if (verificationStatus) query.verificationStatus = verificationStatus;
    if (search) {
      const reg = safeRegex(search);
      if (reg) {
        query.$or = [{ name: reg }, { industry: reg }, { location: reg }];
      }
    }

    const total = await Company.countDocuments(query);
    const companies = await Company.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.json({
      success: true,
      mode,
      companies,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminCompanyById(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const company = await inMemoryStore.findCompanyById(id);
      if (!company) return res.status(404).json({ success: false, message: 'Company not found' });
      const jobs = await inMemoryStore.findJobs({ companyId: id });
      return res.json({ success: true, mode, company, jobs });
    }

    const company = await Company.findById(id);
    if (!company) return res.status(404).json({ success: false, message: 'Company not found' });
    const jobs = await Job.find({ companyId: company.userId || company._id });

    res.json({ success: true, mode, company, jobs });
  } catch (error) {
    next(error);
  }
}

export async function verifyCompany(req, res, next) {
  try {
    const { id } = req.params;
    const { verificationStatus, reason } = req.body;
    const adminId = req.user._id || req.user.id;

    const allowed = ['verified', 'rejected', 'correction_requested', 'pending'];
    if (!allowed.includes(verificationStatus)) {
      return res.status(400).json({ success: false, message: `Invalid status. Must be one of: ${allowed.join(', ')}` });
    }

    if (['rejected', 'correction_requested'].includes(verificationStatus) && (!reason || !reason.trim())) {
      return res.status(400).json({ success: false, message: 'A mandatory reason is required when rejecting or requesting correction.' });
    }

    const mode = getDbMode();
    let updatedCompany = null;

    if (mode === 'in-memory-demo') {
      updatedCompany = await inMemoryStore.updateCompanyVerification(id, {
        verificationStatus,
        verificationReason: reason || '',
        adminId
      });
      if (!updatedCompany) return res.status(404).json({ success: false, message: 'Company not found' });
    } else {
      const company = await Company.findById(id);
      if (!company) return res.status(404).json({ success: false, message: 'Company not found' });

      company.verificationStatus = verificationStatus;
      company.verificationReason = reason || '';
      company.verifiedBy = adminId;
      company.verifiedAt = new Date();
      if (!company.verificationHistory) company.verificationHistory = [];
      company.verificationHistory.push({
        status: verificationStatus,
        reason: reason || '',
        actionBy: adminId,
        createdAt: new Date()
      });
      await company.save();
      updatedCompany = company;
    }

    await recordAudit(req, {
      action: 'COMPANY_VERIFICATION',
      targetType: 'COMPANY',
      targetId: id,
      outcome: 'SUCCESS',
      metadata: { verificationStatus, reason: reason || '' }
    });

    res.json({
      success: true,
      message: `Company status changed to ${verificationStatus}.`,
      company: updatedCompany
    });
  } catch (error) {
    next(error);
  }
}

// 4. Job Moderation
export async function getAdminJobs(req, res, next) {
  try {
    const { moderationStatus, status, search } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const result = await inMemoryStore.findAdminJobs({ moderationStatus, status, search, page, limit });
      return res.json({ success: true, mode, ...result });
    }

    const query = {};
    if (moderationStatus) query.moderationStatus = moderationStatus;
    if (status) query.status = status;
    if (search) {
      const reg = safeRegex(search);
      if (reg) {
        query.$or = [{ title: reg }, { company: reg }, { location: reg }];
      }
    }

    const total = await Job.countDocuments(query);
    const jobs = await Job.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.json({
      success: true,
      mode,
      jobs,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminJobById(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const job = await inMemoryStore.findAdminJobById(id);
      if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
      return res.json({ success: true, mode, job });
    }

    const job = await Job.findById(id);
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
    res.json({ success: true, mode, job });
  } catch (error) {
    next(error);
  }
}

export async function moderateJob(req, res, next) {
  try {
    const { id } = req.params;
    const { moderationStatus, reason } = req.body;
    const adminId = req.user._id || req.user.id;

    const allowed = ['approved', 'flagged', 'suspended', 'pending'];
    if (!allowed.includes(moderationStatus)) {
      return res.status(400).json({ success: false, message: `Invalid moderation status. Must be one of: ${allowed.join(', ')}` });
    }

    if (['flagged', 'suspended'].includes(moderationStatus) && (!reason || !reason.trim())) {
      return res.status(400).json({ success: false, message: 'A mandatory reason is required when flagging or suspending a job.' });
    }

    const mode = getDbMode();
    let updatedJob = null;

    if (mode === 'in-memory-demo') {
      updatedJob = await inMemoryStore.moderateJob(id, { moderationStatus, moderationReason: reason || '', adminId });
      if (!updatedJob) return res.status(404).json({ success: false, message: 'Job not found' });
    } else {
      const job = await Job.findById(id);
      if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

      job.moderationStatus = moderationStatus;
      job.moderationReason = reason || '';
      job.moderatedBy = adminId;
      job.moderatedAt = new Date();
      if (!job.moderationHistory) job.moderationHistory = [];
      job.moderationHistory.push({
        status: moderationStatus,
        reason: reason || '',
        actionBy: adminId,
        createdAt: new Date()
      });
      await job.save();
      updatedJob = job;
    }

    await recordAudit(req, {
      action: 'JOB_MODERATION',
      targetType: 'JOB',
      targetId: id,
      outcome: 'SUCCESS',
      metadata: { moderationStatus, reason: reason || '' }
    });

    res.json({
      success: true,
      message: `Job moderation status set to ${moderationStatus}.`,
      job: updatedJob
    });
  } catch (error) {
    next(error);
  }
}

// 5. Application and Hiring Workflow Oversight (Read-only operational view)
export async function getAdminApplications(req, res, next) {
  try {
    const { status, jobId, search } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const mode = getDbMode();

    let rawApps = [];
    let total = 0;

    if (mode === 'in-memory-demo') {
      const result = await inMemoryStore.findAdminApplications({ status, jobId, search, page, limit });
      rawApps = result.applications;
      total = result.total;
    } else {
      const query = {};
      if (status) query.status = status;
      if (jobId) query.jobId = jobId;
      if (search) {
        const reg = safeRegex(search);
        if (reg) {
          query.$or = [{ candidateName: reg }, { candidateEmail: reg }, { jobTitle: reg }];
        }
      }

      total = await Application.countDocuments(query);
      rawApps = await Application.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit);
    }

    // Operational privacy: mask sensitive internal feedback notes unless owner / super_admin
    const isOwner = req.user?.adminRole === 'owner' || normalizeAdminRole(req.user?.adminRole) === ADMIN_ROLES.SUPER_ADMIN;
    const applications = rawApps.map(app => {
      const doc = typeof app.toObject === 'function' ? app.toObject() : { ...app };
      if (!isOwner && doc.feedbackNotes) {
        doc.feedbackNotes = '[Masked for Non-Owner Privacy]';
      }
      return doc;
    });

    res.json({
      success: true,
      mode,
      applications,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1
    });
  } catch (error) {
    next(error);
  }
}

// 6. Append-Only Audit Logs Viewer
export async function getAdminAuditLogs(req, res, next) {
  try {
    const { action, actorId, targetType, targetId, outcome } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '50', 10) || 50));
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const result = await inMemoryStore.findAuditLogs({ action, actorId, targetType, targetId, outcome, page, limit });
      return res.json({ success: true, mode, ...result });
    }

    const query = {};
    if (action) query.action = action;
    if (actorId) query.actorId = actorId;
    if (targetType) query.targetType = targetType;
    if (targetId) query.targetId = targetId;
    if (outcome) query.outcome = String(outcome).toLowerCase();

    const total = await AuditLog.countDocuments(query);
    const logs = await AuditLog.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.json({
      success: true,
      mode,
      logs,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1
    });
  } catch (error) {
    next(error);
  }
}

// 7. Support & Issue Management
export async function getAdminSupportTickets(req, res, next) {
  try {
    const { status, priority, category, search } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const result = await inMemoryStore.findSupportTickets({ status, priority, category, search, page, limit });
      return res.json({ success: true, mode, ...result });
    }

    const query = {};
    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (category) query.category = category;
    if (search) {
      const reg = safeRegex(search);
      if (reg) {
        query.$or = [{ subject: reg }, { ticketNumber: reg }, { userEmail: reg }, { userName: reg }];
      }
    }

    const total = await SupportTicket.countDocuments(query);
    const tickets = await SupportTicket.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.json({
      success: true,
      mode,
      tickets,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminSupportTicketById(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const ticket = await inMemoryStore.findSupportTicketById(id);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
      return res.json({ success: true, mode, ticket });
    }

    const ticket = await SupportTicket.findById(id);
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    res.json({ success: true, mode, ticket });
  } catch (error) {
    next(error);
  }
}

export async function createAdminSupportTicket(req, res, next) {
  try {
    const { subject, description, category, priority, userEmail, userName } = req.body;
    const adminId = req.user._id || req.user.id;

    if (!subject || !description) {
      return res.status(400).json({ success: false, message: 'Subject and description are required.' });
    }

    const mode = getDbMode();
    let ticket = null;

    if (mode === 'in-memory-demo') {
      ticket = await inMemoryStore.createSupportTicket({
        subject,
        description,
        category: category || 'general',
        priority: priority || 'medium',
        status: 'open',
        createdBy: adminId,
        userEmail: userEmail || req.user.email,
        userName: userName || req.user.name
      });
    } else {
      const count = await SupportTicket.countDocuments();
      const ticketNumber = `TICK-${1000 + count + 1}`;
      ticket = await SupportTicket.create({
        ticketNumber,
        subject,
        description,
        category: category || 'general',
        priority: priority || 'medium',
        status: 'open',
        createdBy: adminId,
        userEmail: userEmail || req.user.email,
        userName: userName || req.user.name
      });
    }

    await recordAudit(req, {
      action: 'SUPPORT_TICKET_CREATE',
      targetType: 'SUPPORT_TICKET',
      targetId: ticket._id,
      outcome: 'SUCCESS',
      metadata: { ticketNumber: ticket.ticketNumber, subject }
    });

    res.status(201).json({
      success: true,
      message: 'Support ticket opened.',
      ticket
    });
  } catch (error) {
    next(error);
  }
}

export async function updateAdminSupportTicket(req, res, next) {
  try {
    const { id } = req.params;
    const { status, priority, assignedTo } = req.body;
    const mode = getDbMode();

    let updatedTicket = null;
    if (mode === 'in-memory-demo') {
      updatedTicket = await inMemoryStore.updateSupportTicket(id, { status, priority, assignedTo });
      if (!updatedTicket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    } else {
      const ticket = await SupportTicket.findById(id);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });

      if (status) ticket.status = status;
      if (priority) ticket.priority = priority;
      if (assignedTo !== undefined) ticket.assignedTo = assignedTo;
      ticket.updatedAt = new Date();
      await ticket.save();
      updatedTicket = ticket;
    }

    await recordAudit(req, {
      action: 'SUPPORT_TICKET_UPDATE',
      targetType: 'SUPPORT_TICKET',
      targetId: id,
      outcome: 'SUCCESS',
      metadata: { status, priority, assignedTo }
    });

    res.json({
      success: true,
      message: 'Support ticket updated.',
      ticket: updatedTicket
    });
  } catch (error) {
    next(error);
  }
}

export async function addSupportTicketNote(req, res, next) {
  try {
    const { id } = req.params;
    const { note } = req.body;
    const authorId = req.user._id || req.user.id;
    const authorName = req.user.name || 'Staff Member';

    if (!note || !note.trim()) {
      return res.status(400).json({ success: false, message: 'Note text cannot be empty.' });
    }

    const mode = getDbMode();
    let ticket = null;

    if (mode === 'in-memory-demo') {
      ticket = await inMemoryStore.addSupportTicketNote(id, { note, author: authorId, authorName });
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    } else {
      ticket = await SupportTicket.findById(id);
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });

      ticket.notes.push({
        note,
        author: authorId,
        authorName,
        createdAt: new Date()
      });
      ticket.updatedAt = new Date();
      await ticket.save();
    }

    res.json({
      success: true,
      message: 'Internal note added to ticket.',
      ticket
    });
  } catch (error) {
    next(error);
  }
}

// 8. Platform Admin Settings
export async function getAdminSettings(req, res, next) {
  try {
    const mode = getDbMode();
    if (mode === 'in-memory-demo') {
      const value = await inMemoryStore.getAdminSettings('platform_config');
      return res.json({ success: true, mode, settings: value });
    }

    let setting = await AdminSetting.findOne({ key: 'platform_config' });
    if (!setting) {
      setting = await AdminSetting.create({
        key: 'platform_config',
        value: {
          allowCompanyRegistration: true,
          requireJobModeration: false,
          defaultCandidateReviewPeriodDays: 14,
          maintenanceMode: false
        },
        updatedBy: req.user._id || req.user.id
      });
    }

    res.json({ success: true, mode, settings: setting.value });
  } catch (error) {
    next(error);
  }
}

export async function updateAdminSettings(req, res, next) {
  try {
    if (req.user.adminRole !== 'owner' && normalizeAdminRole(req.user.adminRole) !== ADMIN_ROLES.SUPER_ADMIN) {
      return res.status(403).json({ success: false, message: 'Only Platform Owners can update platform settings.' });
    }

    const { allowCompanyRegistration, requireJobModeration, defaultCandidateReviewPeriodDays, maintenanceMode } = req.body;
    const adminId = req.user._id || req.user.id;
    const updates = {};
    if (typeof allowCompanyRegistration === 'boolean') updates.allowCompanyRegistration = allowCompanyRegistration;
    if (typeof requireJobModeration === 'boolean') updates.requireJobModeration = requireJobModeration;
    if (Number.isInteger(Number(defaultCandidateReviewPeriodDays))) {
      updates.defaultCandidateReviewPeriodDays = Number(defaultCandidateReviewPeriodDays);
    }
    if (typeof maintenanceMode === 'boolean') updates.maintenanceMode = maintenanceMode;

    const mode = getDbMode();
    let newSettings = null;

    if (mode === 'in-memory-demo') {
      newSettings = await inMemoryStore.updateAdminSettings('platform_config', updates, adminId);
    } else {
      let setting = await AdminSetting.findOne({ key: 'platform_config' });
      if (!setting) {
        setting = new AdminSetting({ key: 'platform_config', value: updates, updatedBy: adminId });
      } else {
        setting.value = { ...setting.value, ...updates };
        setting.updatedBy = adminId;
      }
      await setting.save();
      newSettings = setting.value;
    }

    await recordAudit(req, {
      action: 'ADMIN_SETTINGS_UPDATE',
      targetType: 'SYSTEM',
      targetId: 'platform_config',
      outcome: 'SUCCESS',
      metadata: updates
    });

    res.json({
      success: true,
      message: 'Platform settings updated successfully.',
      settings: newSettings
    });
  } catch (error) {
    next(error);
  }
}

// 9. Reports & CSV Export with Formula Injection Protection
function escapeCsvValue(val) {
  if (val === null || val === undefined) return '""';
  let str = String(val);
  // Formula Injection Protection: neutralise formula starters =, +, -, @, \t, \r
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  // Escape quotes
  str = str.replace(/"/g, '""');
  return `"${str}"`;
}

export async function exportReportCsv(req, res, next) {
  try {
    const { type } = req.params; // users, companies, jobs, audit_logs
    const mode = getDbMode();
    let csvRows = [];
    let filename = `hirevoxa_report_${type}_${Date.now()}.csv`;

    if (type === 'users') {
      let users = [];
      if (mode === 'in-memory-demo') {
        const result = await inMemoryStore.findAdminUsers({ limit: 1000 });
        users = result.users;
      } else {
        users = await User.find().select('-password').limit(1000);
      }

      csvRows.push(['User ID', 'Name', 'Email', 'Role', 'Admin Role', 'Status', 'Company Name', 'Created At'].map(escapeCsvValue).join(','));
      for (const u of users) {
        csvRows.push([
          u._id || u.id,
          u.name,
          u.email,
          u.role,
          u.adminRole || 'None',
          u.status || 'active',
          u.companyName || '',
          u.createdAt ? new Date(u.createdAt).toISOString() : ''
        ].map(escapeCsvValue).join(','));
      }
    } else if (type === 'companies') {
      let companies = [];
      if (mode === 'in-memory-demo') {
        const result = await inMemoryStore.findAdminCompanies({ limit: 1000 });
        companies = result.companies;
      } else {
        companies = await Company.find().limit(1000);
      }

      csvRows.push(['Company ID', 'Name', 'Industry', 'Location', 'Verification Status', 'Verification Reason', 'Created At'].map(escapeCsvValue).join(','));
      for (const c of companies) {
        csvRows.push([
          c._id || c.id,
          c.name,
          c.industry || '',
          c.location || '',
          c.verificationStatus || 'pending',
          c.verificationReason || '',
          c.createdAt ? new Date(c.createdAt).toISOString() : ''
        ].map(escapeCsvValue).join(','));
      }
    } else if (type === 'jobs') {
      let jobs = [];
      if (mode === 'in-memory-demo') {
        const result = await inMemoryStore.findAdminJobs({ limit: 1000 });
        jobs = result.jobs;
      } else {
        jobs = await Job.find().limit(1000);
      }

      csvRows.push(['Job ID', 'Title', 'Company', 'Status', 'Moderation Status', 'Moderation Reason', 'Location', 'Created At'].map(escapeCsvValue).join(','));
      for (const j of jobs) {
        csvRows.push([
          j._id || j.id,
          j.title,
          j.company,
          j.status,
          j.moderationStatus || 'approved',
          j.moderationReason || '',
          j.location || '',
          j.createdAt ? new Date(j.createdAt).toISOString() : ''
        ].map(escapeCsvValue).join(','));
      }
    } else if (type === 'audit_logs') {
      let logs = [];
      if (mode === 'in-memory-demo') {
        const result = await inMemoryStore.findAuditLogs({ limit: 1000 });
        logs = result.logs;
      } else {
        logs = await AuditLog.find().limit(1000);
      }

      csvRows.push(['Log ID', 'Actor Email', 'Actor Role', 'Action', 'Target Type', 'Target ID', 'Outcome', 'IP Address', 'Created At'].map(escapeCsvValue).join(','));
      for (const l of logs) {
        csvRows.push([
          l._id || l.id,
          l.actorEmail,
          l.actorRole,
          l.action,
          l.targetType,
          l.targetId,
          l.outcome,
          l.ipAddress || '',
          l.createdAt ? new Date(l.createdAt).toISOString() : ''
        ].map(escapeCsvValue).join(','));
      }
    } else {
      return res.status(400).json({ success: false, message: 'Invalid report export type. Supported: users, companies, jobs, audit_logs' });
    }

    await recordAudit(req, {
      action: 'DATA_EXPORT_CSV',
      targetType: 'REPORT',
      targetId: type,
      outcome: 'SUCCESS',
      metadata: { rowCount: csvRows.length - 1 }
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csvRows.join('\r\n'));
  } catch (error) {
    next(error);
  }
}

// ==========================================
// 8. Team Management & Cryptographic Invitations
// ==========================================

/**
 * Invite a new platform administrator with cryptographic time-limited single-use token.
 */
export async function inviteTeamMember(req, res, next) {
  try {
    const { email, role, inviterPassword } = req.body;
    const adminId = req.user?._id || req.user?.id;

    if (!email || typeof email !== 'string') {
      return res.status(400).json({ success: false, message: 'Valid email address is required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      return res.status(400).json({ success: false, message: 'A valid email format is required.' });
    }

    if (!role || typeof role !== 'string' || !role.trim()) {
      return res.status(400).json({
        success: false,
        message: `Administrator role is required. Allowed roles: ${Object.values(ADMIN_ROLES).join(', ')}`
      });
    }

    const rawRole = role.trim().toLowerCase();
    const canonicalRoles = Object.values(ADMIN_ROLES);
    let targetRole = null;
    if (canonicalRoles.includes(rawRole)) {
      targetRole = rawRole;
    } else if (rawRole === 'owner') {
      targetRole = ADMIN_ROLES.SUPER_ADMIN;
    } else if (rawRole === 'ops_admin') {
      targetRole = ADMIN_ROLES.OPERATIONS_ADMIN;
    }

    if (!targetRole) {
      return res.status(400).json({
        success: false,
        message: `Invalid administrator role. Allowed roles: ${canonicalRoles.join(', ')}`
      });
    }

    const mode = getDbMode();

    // Role Escalation Rule: Only the Primary Owner can invite a Super Admin, requiring password re-entry
    if (targetRole === ADMIN_ROLES.SUPER_ADMIN) {
      const isOwner = await isPrimaryOwnerUser(req.adminUser || req.user);
      if (!isOwner) {
        return res.status(403).json({
          success: false,
          message: 'Only the Primary Owner can invite a Super Admin.'
        });
      }

      if (!inviterPassword || typeof inviterPassword !== 'string') {
        return res.status(401).json({
          success: false,
          message: 'Password confirmation required to invite a Super Admin.'
        });
      }

      let isMatch = false;
      if (mode === 'in-memory-demo') {
        const inviter = inMemoryStore.users?.find(
          (u) => String(u._id) === String(req.user.id) || String(u.id) === String(req.user.id)
        );
        const bcrypt = (await import('bcryptjs')).default;
        isMatch = inviter && bcrypt.compareSync(inviterPassword, inviter.password);
      } else {
        const inviter = await User.findById(req.user.id);
        isMatch = inviter && (await inviter.comparePassword(inviterPassword));
      }

      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: 'Invalid inviter password confirmation.'
        });
      }
    }

    // Database-backed rate limiting for invite sending (serverless persistent)
    if (mode === 'mongodb') {
      const oneHourAgo = new Date(Date.now() - 3600 * 1000);
      const recentInvites = await AdminInvitation.countDocuments({
        invitedBy: adminId,
        createdAt: { $gt: oneHourAgo }
      });
      if (recentInvites >= 20) {
        return res.status(429).json({
          success: false,
          error: 'Rate limit exceeded: maximum 20 invitations per hour. Please try again later.'
        });
      }
    }

    // Reject if email is associated with existing employer, candidate, or admin account
    let existingUser = null;
    if (mode === 'in-memory-demo') {
      existingUser = inMemoryStore.users?.find(
        (u) => (u.email || '').trim().toLowerCase() === normalizedEmail
      );
    } else {
      existingUser = await User.findOne({ email: normalizedEmail });
    }

    if (existingUser) {
      if (existingUser.role !== 'admin') {
        return res.status(400).json({
          success: false,
          message: 'This email is already associated with an existing client or candidate account.'
        });
      }
      return res.status(400).json({
        success: false,
        message: 'An administrator account with this email already exists.'
      });
    }

    // Cryptographic token generation: 32 bytes (256 bits) of entropy
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresHours = 48;
    const expiresAt = new Date(Date.now() + expiresHours * 60 * 60 * 1000);

    let invitation = null;
    if (mode === 'in-memory-demo') {
      invitation = await inMemoryStore.createAdminInvitation({
        email: normalizedEmail,
        role: targetRole,
        tokenHash,
        expiresAt,
        status: 'pending',
        invitedBy: req.user.id,
        inviterEmail: req.user.email
      });
    } else {
      // Invalidate any previously pending invitations for this email address
      await AdminInvitation.updateMany(
        { email: normalizedEmail, status: 'pending' },
        { $set: { status: 'revoked', revokedAt: new Date() } }
      );

      invitation = await AdminInvitation.create({
        email: normalizedEmail,
        role: targetRole,
        tokenHash,
        expiresAt,
        status: 'pending',
        invitedBy: req.user.id,
        inviterEmail: req.user.email
      });
    }

    // Construct invitation URL using authoritative configured frontend URL (never Host header)
    // Uses URL fragment (#token=...) so the sensitive secret never reaches server/CDN access logs
    const frontendBase = resolveFrontendBaseUrl();
    const inviteUrl = `${frontendBase}/accept-invitation#token=${rawToken}`;

    // Guarded local outbox: allowed STRICTLY in non-production with explicit QA flag, never on Vercel, and NEVER against production database 'hirevoxa'
    const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.VERCEL_URL || process.env.VERCEL_BRANCH_URL);
    if (!isVercel && process.env.NODE_ENV !== 'production' && process.env.QA_LOCAL_OUTBOX === 'true') {
      const activeDb = getDbName();
      if (activeDb === 'hirevoxa') {
        console.warn('[QA Outbox Refusal] Writing QA outbox against production database hirevoxa is strictly prohibited.');
      } else {
        try {
          const fs = await import('fs');
          const path = await import('path');
          const outboxDir = path.resolve(process.cwd(), 'scratch');
          if (!fs.existsSync(outboxDir)) fs.mkdirSync(outboxDir, { recursive: true });
          const outboxPath = path.join(outboxDir, 'qa_email_outbox.json');
          const existingOutbox = fs.existsSync(outboxPath) ? JSON.parse(fs.readFileSync(outboxPath, 'utf8')) : [];
          existingOutbox.push({
            to: normalizedEmail,
            role: targetRole,
            inviteUrl,
            rawToken,
            createdAt: new Date().toISOString()
          });
          fs.writeFileSync(outboxPath, JSON.stringify(existingOutbox, null, 2));
        } catch (err) {
          console.warn('[QA Outbox Error]', err.message);
        }
      }
    }

    // Email Delivery: Attempt dispatch via configured provider (SMTP / Resend / test transport)
    const emailResult = await sendAdminInvitationEmail({
      email: normalizedEmail,
      role: targetRole,
      inviteUrl,
      inviterEmail: req.user.email,
      expiresHours
    });

    let deliveryStatus = 'blocked';
    let deliveryError = '';
    let message = 'email provider not configured; invitation NOT delivered';

    if (emailResult.success) {
      deliveryStatus = 'delivered';
      message = `Invitation successfully dispatched to ${normalizedEmail}.`;
    } else if (emailResult.tier === 'blocked') {
      deliveryStatus = 'blocked';
      deliveryError = emailResult.error || 'Email provider not configured';
      message = 'email provider not configured; invitation NOT delivered';
    } else {
      deliveryStatus = 'failed';
      deliveryError = emailResult.error || 'Failed to dispatch email';
      message = `Invitation created, but email delivery failed: ${deliveryError}`;
    }

    if (mode === 'in-memory-demo') {
      await inMemoryStore.updateAdminInvitation(invitation._id, {
        deliveryStatus,
        deliveryError,
        status: deliveryStatus === 'delivered' ? 'delivered' : 'pending',
        lastDeliveredAt: deliveryStatus === 'delivered' ? new Date() : null
      });
    } else {
      invitation.deliveryStatus = deliveryStatus;
      invitation.deliveryError = deliveryError;
      if (deliveryStatus === 'delivered') {
        invitation.status = 'delivered';
        invitation.lastDeliveredAt = new Date();
      }
      await invitation.save();
    }

    await recordAudit(req, {
      action: 'ADMIN_INVITATION_CREATED',
      targetType: 'AdminInvitation',
      targetId: String(invitation._id),
      outcome: 'SUCCESS',
      metadata: {
        email: normalizedEmail,
        role: targetRole,
        deliveryStatus,
        deliveryError: deliveryError || undefined,
        expiresAt: expiresAt.toISOString()
      }
    });

    res.status(201).json({
      success: true,
      message,
      deliveryStatus,
      deliveryError: deliveryError || undefined,
      invitation: {
        id: invitation._id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        deliveryStatus: invitation.deliveryStatus,
        deliveryError: invitation.deliveryError,
        expiresAt: invitation.expiresAt
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * List all active administrators.
 */
export async function listTeamMembers(req, res, next) {
  try {
    const mode = getDbMode();
    let rawAdmins = [];

    if (mode === 'in-memory-demo') {
      rawAdmins = (inMemoryStore.users || []).filter((u) => u.role === 'admin');
    } else {
      rawAdmins = await User.find({ role: 'admin' })
        .select('-password')
        .sort({ createdAt: -1 })
        .lean();
    }

    const team = rawAdmins.map((admin) => {
      const normalized = {
        ...admin,
        adminRole: normalizeAdminRole(admin.adminRole)
      };
      return redactSensitiveFields(normalized, req.user.adminRole);
    });

    res.json({
      success: true,
      team,
      members: team,
      total: team.length
    });
  } catch (error) {
    next(error);
  }
}

/**
 * List pending and active administrator invitations.
 */
export async function listTeamInvitations(req, res, next) {
  try {
    const mode = getDbMode();
    let invitations = [];

    if (mode === 'in-memory-demo') {
      invitations = await inMemoryStore.findAdminInvitations();
    } else {
      invitations = await AdminInvitation.find()
        .select('-tokenHash')
        .sort({ createdAt: -1 })
        .lean();
    }

    res.json({
      success: true,
      invitations,
      total: invitations.length
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Resend an existing pending invitation (generates a new token and resets 48h expiration).
 */
export async function resendTeamInvitation(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    let invite = null;
    if (mode === 'in-memory-demo') {
      invite = await inMemoryStore.findAdminInvitationById(id);
    } else {
      invite = await AdminInvitation.findById(id);
    }

    if (!invite) {
      return res.status(404).json({
        success: false,
        message: 'Active invitation not found.'
      });
    }

    if (invite.status === 'accepted') {
      return res.status(400).json({
        success: false,
        message: 'Invitation has already been accepted.'
      });
    }

    if (invite.status === 'revoked') {
      return res.status(400).json({
        success: false,
        message: 'Invitation has been revoked. Create a new invitation instead.'
      });
    }

    // Invalidate previous token and generate fresh 32-byte cryptographic token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresHours = 48;
    const expiresAt = new Date(Date.now() + expiresHours * 60 * 60 * 1000);

    invite.tokenHash = tokenHash;
    invite.expiresAt = expiresAt;

    if (mode !== 'in-memory-demo') {
      await invite.save();
    }

    const frontendBase = resolveFrontendBaseUrl();
    const inviteUrl = `${frontendBase}/accept-invitation#token=${rawToken}`;

    const isVercelResend = Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.VERCEL_URL || process.env.VERCEL_BRANCH_URL);
    if (!isVercelResend && process.env.NODE_ENV !== 'production' && process.env.QA_LOCAL_OUTBOX === 'true') {
      const activeDb = getDbName();
      if (activeDb === 'hirevoxa') {
        console.warn('[QA Outbox Refusal] Writing QA outbox against production database hirevoxa is strictly prohibited.');
      } else {
        try {
          const fs = await import('fs');
          const path = await import('path');
          const outboxDir = path.resolve(process.cwd(), 'scratch');
          if (!fs.existsSync(outboxDir)) fs.mkdirSync(outboxDir, { recursive: true });
          const outboxPath = path.join(outboxDir, 'qa_email_outbox.json');
          const existingOutbox = fs.existsSync(outboxPath) ? JSON.parse(fs.readFileSync(outboxPath, 'utf8')) : [];
          existingOutbox.push({
            to: invite.email,
            role: invite.role,
            inviteUrl,
            rawToken,
            resend: true,
            createdAt: new Date().toISOString()
          });
          fs.writeFileSync(outboxPath, JSON.stringify(existingOutbox, null, 2));
        } catch (err) {
          console.warn('[QA Outbox Error]', err.message);
        }
      }
    }

    // Email Delivery: Attempt dispatch via configured provider (SMTP / Resend / test transport)
    const emailResult = await sendAdminInvitationEmail({
      email: invite.email,
      role: invite.role,
      inviteUrl,
      inviterEmail: req.user.email,
      expiresHours,
      resend: true
    });

    let deliveryStatus = 'blocked';
    let deliveryError = '';
    let message = 'email provider not configured; invitation NOT delivered';

    if (emailResult.success) {
      deliveryStatus = 'delivered';
      message = `Invitation resent to ${invite.email}.`;
    } else if (emailResult.tier === 'blocked') {
      deliveryStatus = 'blocked';
      deliveryError = emailResult.error || 'Email provider not configured';
      message = 'email provider not configured; invitation NOT delivered';
    } else {
      deliveryStatus = 'failed';
      deliveryError = emailResult.error || 'Failed to dispatch email';
      message = `Invitation refreshed, but email delivery failed: ${deliveryError}`;
    }

    if (mode === 'in-memory-demo') {
      await inMemoryStore.updateAdminInvitation(invite._id, {
        deliveryStatus,
        deliveryError,
        status: deliveryStatus === 'delivered' ? 'delivered' : 'pending',
        lastDeliveredAt: deliveryStatus === 'delivered' ? new Date() : null
      });
    } else {
      invite.deliveryStatus = deliveryStatus;
      invite.deliveryError = deliveryError;
      if (deliveryStatus === 'delivered') {
        invite.status = 'delivered';
        invite.lastDeliveredAt = new Date();
      }
      await invite.save();
    }

    await recordAudit(req, {
      action: 'ADMIN_INVITATION_RESENT',
      targetType: 'AdminInvitation',
      targetId: String(invite._id),
      outcome: 'SUCCESS',
      metadata: {
        email: invite.email,
        role: invite.role,
        deliveryStatus,
        deliveryError: deliveryError || undefined
      }
    });

    res.json({
      success: true,
      message,
      deliveryStatus,
      deliveryError: deliveryError || undefined,
      invitation: {
        id: invite._id,
        email: invite.email,
        role: invite.role,
        status: invite.status,
        deliveryStatus: invite.deliveryStatus,
        deliveryError: invite.deliveryError,
        expiresAt: invite.expiresAt
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Revoke a pending administrator invitation.
 */
export async function revokeTeamInvitation(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    let invite = null;
    if (mode === 'in-memory-demo') {
      const existing = await inMemoryStore.findAdminInvitationById(id);
      if (!existing || ['accepted', 'revoked'].includes(existing.status)) {
        return res.status(400).json({
          success: false,
          message: 'Active invitation not found or already revoked/accepted.'
        });
      }
      invite = await inMemoryStore.updateAdminInvitation(id, {
        status: 'revoked',
        revokedAt: new Date()
      });
    } else {
      invite = await AdminInvitation.findOneAndUpdate(
        { _id: id, status: { $in: ['pending', 'delivered', 'delivery_failed'] } },
        { $set: { status: 'revoked', revokedAt: new Date() } },
        { new: true }
      );
    }

    if (!invite) {
      return res.status(400).json({
        success: false,
        message: 'Active invitation not found or already revoked/accepted.'
      });
    }

    await recordAudit(req, {
      action: 'ADMIN_INVITATION_REVOKED',
      targetType: 'AdminInvitation',
      targetId: String(invite._id),
      outcome: 'SUCCESS',
      metadata: { email: invite.email, role: invite.role }
    });

    res.json({
      success: true,
      message: 'Invitation successfully revoked.'
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Change administrator role with strict privilege checks.
 */
export async function updateTeamMemberRole(req, res, next) {
  try {
    const { id } = req.params;
    const { role } = req.body;
    const actorRole = normalizeAdminRole(req.user.adminRole);

    // Protection 1: Self-role-change forbidden (checked first before any DB query)
    if (String(req.user.id) === String(id) || String(req.user._id) === String(id)) {
      return res.status(403).json({
        success: false,
        message: 'Administrators cannot change their own role.'
      });
    }

    const mode = getDbMode();
    let targetUser = null;

    if (mode === 'in-memory-demo') {
      targetUser = inMemoryStore.users?.find(
        (u) => String(u._id) === String(id) || String(u.id) === String(id)
      );
    } else {
      targetUser = await User.findById(id);
    }

    if (!targetUser || targetUser.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'Administrator account not found.' });
    }

    if (!role || typeof role !== 'string' || !role.trim()) {
      return res.status(400).json({
        success: false,
        message: `Administrator role is required. Allowed roles: ${Object.values(ADMIN_ROLES).join(', ')}`
      });
    }

    const targetRole = normalizeAdminRole(targetUser.adminRole);
    const rawNewRole = role.trim().toLowerCase();
    const canonicalRoles = Object.values(ADMIN_ROLES);
    let newRole = null;
    if (canonicalRoles.includes(rawNewRole)) {
      newRole = rawNewRole;
    } else if (rawNewRole === 'owner') {
      newRole = ADMIN_ROLES.SUPER_ADMIN;
    } else if (rawNewRole === 'ops_admin') {
      newRole = ADMIN_ROLES.OPERATIONS_ADMIN;
    }

    if (!newRole) {
      return res.status(400).json({
        success: false,
        message: `Invalid administrator role. Allowed roles: ${canonicalRoles.join(', ')}`
      });
    }

    // Protection 1.5: Last active Super Admin demotion safeguard
    if (targetRole === ADMIN_ROLES.SUPER_ADMIN && newRole !== ADMIN_ROLES.SUPER_ADMIN) {
      let remainingSuperAdmins = 0;
      if (mode === 'in-memory-demo') {
        remainingSuperAdmins = (inMemoryStore.users || []).filter(
          (u) =>
            isSuperAdminUser(u) &&
            (u.status || 'active') === 'active' &&
            String(u._id) !== String(id)
        ).length;
      } else {
        remainingSuperAdmins = await User.countDocuments({
          ...SUPER_ADMIN_MONGO_CRITERIA,
          status: 'active',
          _id: { $ne: targetUser._id }
        });
      }

      if (remainingSuperAdmins === 0) {
        return res.status(400).json({
          success: false,
          message: 'Cannot demote the last active Super Admin.'
        });
      }
    }

    // Protection 2: Primary Owner cannot be demoted or modified through team management
    const isTargetPrimaryOwner = await isPrimaryOwnerUser(targetUser);
    if (isTargetPrimaryOwner) {
      return res.status(403).json({
        success: false,
        message: 'The Primary Owner cannot be demoted, suspended, or modified through team management.'
      });
    }

    // Protection 2.5: Operations Admin cannot modify Super Admin
    if (actorRole === ADMIN_ROLES.OPERATIONS_ADMIN && targetRole === ADMIN_ROLES.SUPER_ADMIN) {
      return res.status(403).json({
        success: false,
        message: 'Operations Admin cannot modify Super Admin accounts.'
      });
    }

    // Protection 3: Promoting to Super Admin requires Primary Owner
    if (newRole === ADMIN_ROLES.SUPER_ADMIN) {
      const isActorOwner = await isPrimaryOwnerUser(req.adminUser || req.user);
      if (!isActorOwner) {
        return res.status(403).json({
          success: false,
          message: 'Only the Primary Owner can appoint or promote a Super Admin.'
        });
      }
    }

    // Protection 3.5: Demoting a Super Admin requires Primary Owner
    if (targetRole === ADMIN_ROLES.SUPER_ADMIN && newRole !== ADMIN_ROLES.SUPER_ADMIN) {
      const isActorOwner = await isPrimaryOwnerUser(req.adminUser || req.user);
      if (!isActorOwner) {
        return res.status(403).json({
          success: false,
          message: 'Only the Primary Owner can demote a Super Admin.'
        });
      }
    }

    targetUser.adminRole = newRole;
    // Immediate session invalidation: bump tokenVersion so updated role/permissions take immediate effect
    targetUser.tokenVersion = (targetUser.tokenVersion || 0) + 1;
    if (mode !== 'in-memory-demo') {
      await targetUser.save();
    }

    await recordAudit(req, {
      action: 'ADMIN_ROLE_CHANGED',
      targetType: 'User',
      targetId: String(targetUser._id),
      outcome: 'SUCCESS',
      metadata: {
        targetEmail: targetUser.email,
        previousRole: targetRole,
        newRole
      }
    });

    const userObj = targetUser.toObject ? targetUser.toObject() : targetUser;
    res.json({
      success: true,
      message: `Administrator role successfully updated to ${newRole}.`,
      user: redactSensitiveFields(userObj, actorRole)
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Suspend or reactivate administrator account with strict privilege checks.
 */
export async function updateTeamMemberStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;
    const actorRole = normalizeAdminRole(req.user.adminRole);

    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status. Must be active or suspended.' });
    }

    // Protection 1: Self-suspension forbidden (checked first before any DB query)
    if (String(req.user.id) === String(id) || String(req.user._id) === String(id)) {
      return res.status(403).json({
        success: false,
        message: 'Administrators cannot suspend their own account.'
      });
    }

    const mode = getDbMode();
    let targetUser = null;

    if (mode === 'in-memory-demo') {
      targetUser = inMemoryStore.users?.find(
        (u) => String(u._id) === String(id) || String(u.id) === String(id)
      );
    } else {
      targetUser = await User.findById(id);
    }

    if (!targetUser || targetUser.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'Administrator account not found.' });
    }

    const targetRole = normalizeAdminRole(targetUser.adminRole);

    // Protection 1.5: Last active Super Admin suspension safeguard
    if (targetRole === ADMIN_ROLES.SUPER_ADMIN && status === 'suspended') {
      let remainingSuperAdmins = 0;
      if (mode === 'in-memory-demo') {
        remainingSuperAdmins = (inMemoryStore.users || []).filter(
          (u) =>
            isSuperAdminUser(u) &&
            (u.status || 'active') === 'active' &&
            String(u._id) !== String(id)
        ).length;
      } else {
        remainingSuperAdmins = await User.countDocuments({
          ...SUPER_ADMIN_MONGO_CRITERIA,
          status: 'active',
          _id: { $ne: targetUser._id }
        });
      }

      if (remainingSuperAdmins === 0) {
        return res.status(400).json({
          success: false,
          message: 'Cannot suspend the last active Super Admin.'
        });
      }
    }

    // Protection 2: Primary Owner cannot be suspended
    const isTargetPrimaryOwner = await isPrimaryOwnerUser(targetUser);
    if (isTargetPrimaryOwner) {
      return res.status(403).json({
        success: false,
        message: 'The Primary Owner cannot be suspended or deactivated.'
      });
    }

    // Protection 2.5: Operations Admin cannot modify Super Admin
    if (actorRole === ADMIN_ROLES.OPERATIONS_ADMIN && targetRole === ADMIN_ROLES.SUPER_ADMIN) {
      return res.status(403).json({
        success: false,
        message: 'Operations Admin cannot modify Super Admin accounts.'
      });
    }

    // Protection 2.8: Suspending a Super Admin requires Primary Owner
    if (targetRole === ADMIN_ROLES.SUPER_ADMIN && status === 'suspended') {
      const isActorOwner = await isPrimaryOwnerUser(req.adminUser || req.user);
      if (!isActorOwner) {
        return res.status(403).json({
          success: false,
          message: 'Only the Primary Owner can suspend a Super Admin.'
        });
      }
    }

    targetUser.status = status;
    targetUser.suspendedReason = reason || '';
    targetUser.suspendedAt = status === 'suspended' ? new Date() : null;
    // Immediate session invalidation: bump tokenVersion so suspended account cannot make requests
    targetUser.tokenVersion = (targetUser.tokenVersion || 0) + 1;

    if (mode !== 'in-memory-demo') {
      await targetUser.save();
    }

    await recordAudit(req, {
      action: status === 'suspended' ? 'ADMIN_SUSPENDED' : 'ADMIN_REACTIVATED',
      targetType: 'User',
      targetId: String(targetUser._id),
      outcome: 'SUCCESS',
      metadata: {
        targetEmail: targetUser.email,
        status,
        reason: reason || ''
      }
    });

    const userObj = targetUser.toObject ? targetUser.toObject() : targetUser;
    res.json({
      success: true,
      message: `Administrator account successfully ${status === 'suspended' ? 'suspended' : 'reactivated'}.`,
      user: redactSensitiveFields(userObj, actorRole)
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Revoke administrator role and access.
 * Immediately invalidates all active sessions (bumps tokenVersion)
 * and sets status to 'suspended' with reason.
 * The Primary Owner CANNOT be revoked or suspended.
 */
export async function revokeTeamMemberAccess(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const actorRole = normalizeAdminRole(req.user.adminRole);

    // Protection 1: Self-revocation forbidden
    if (String(req.user.id) === String(id) || String(req.user._id) === String(id)) {
      return res.status(403).json({
        success: false,
        message: 'Administrators cannot revoke their own account or permissions.'
      });
    }

    const mode = getDbMode();
    let targetUser = null;

    if (mode === 'in-memory-demo') {
      targetUser = inMemoryStore.users?.find(
        (u) => String(u._id) === String(id) || String(u.id) === String(id)
      );
    } else {
      targetUser = await User.findById(id);
    }

    if (!targetUser || targetUser.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'Administrator account not found.' });
    }

    const targetRole = normalizeAdminRole(targetUser.adminRole);

    // Protection 2: Primary Owner CANNOT be revoked or suspended
    const isTargetPrimaryOwner = await isPrimaryOwnerUser(targetUser);
    if (isTargetPrimaryOwner) {
      return res.status(403).json({
        success: false,
        message: 'The Primary Owner cannot be revoked, demoted, or suspended.'
      });
    }

    // Protection 2.5: Subordinate admins (e.g. Operations Admin) cannot revoke Super Admin
    if (targetRole === ADMIN_ROLES.SUPER_ADMIN) {
      const isActorOwner = await isPrimaryOwnerUser(req.adminUser || req.user);
      if (!isActorOwner) {
        return res.status(403).json({
          success: false,
          message: 'Only the Primary Owner can revoke Super Admin accounts.'
        });
      }
    } else if (actorRole === ADMIN_ROLES.OPERATIONS_ADMIN && targetRole === ADMIN_ROLES.SUPER_ADMIN) {
      return res.status(403).json({
        success: false,
        message: 'Operations Admin cannot revoke Super Admin accounts.'
      });
    }

    // Protection 3: Last active Super Admin safeguard
    if (targetRole === ADMIN_ROLES.SUPER_ADMIN) {
      let remainingSuperAdmins = 0;
      if (mode === 'in-memory-demo') {
        remainingSuperAdmins = (inMemoryStore.users || []).filter(
          (u) =>
            isSuperAdminUser(u) &&
            (u.status || 'active') === 'active' &&
            String(u._id) !== String(id)
        ).length;
      } else {
        remainingSuperAdmins = await User.countDocuments({
          ...SUPER_ADMIN_MONGO_CRITERIA,
          status: 'active',
          _id: { $ne: targetUser._id }
        });
      }

      if (remainingSuperAdmins === 0) {
        return res.status(400).json({
          success: false,
          message: 'Cannot revoke the last active Super Admin.'
        });
      }
    }

    const revocationReason = reason?.trim() || 'Administrative access revoked by Administrator';
    targetUser.status = 'suspended';
    targetUser.suspendedReason = revocationReason;
    targetUser.suspendedAt = new Date();
    // Immediate token invalidation across all devices and active sessions
    targetUser.tokenVersion = (targetUser.tokenVersion || 0) + 1;

    if (mode !== 'in-memory-demo') {
      await targetUser.save();
    }

    await recordAudit(req, {
      action: 'ADMIN_ACCESS_REVOKED',
      targetType: 'User',
      targetId: String(targetUser._id),
      outcome: 'SUCCESS',
      reason: revocationReason,
      metadata: {
        targetEmail: targetUser.email,
        targetRole,
        revokedBy: req.user.email
      }
    });

    const userObj = targetUser.toObject ? targetUser.toObject() : targetUser;
    return res.status(200).json({
      success: true,
      message: `Administrative access for ${targetUser.email} has been revoked. All active sessions terminated.`,
      user: redactSensitiveFields(userObj, actorRole)
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Check and return sanitized email provider status and connectivity.
 */
export async function getEmailStatus(req, res, next) {
  try {
    const status = getEmailProviderStatus();
    let verified = false;
    let verificationError = null;

    if (status.configured) {
      const ver = await verifyEmailProviderConnection();
      verified = ver.verified;
      verificationError = ver.error || null;
    }

    res.json({
      success: true,
      emailStatus: {
        ...status,
        verified,
        verificationError,
        database: getDbName()
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Intervene in an Application: appends to status history and writes audit entry without overwriting history.
 */
export async function interveneApplication(req, res, next) {
  try {
    const { id } = req.params;
    const { status: newStatus, reason, internalNotes } = req.body;

    const validStatuses = ['Submitted', 'Under Review', 'Shortlisted', 'Interview', 'Offered', 'Hired', 'Rejected', 'Withdrawn'];
    if (!newStatus || !validStatuses.includes(newStatus)) {
      return res.status(400).json({
        success: false,
        message: `Invalid application status. Allowed: ${validStatuses.join(', ')}`
      });
    }

    const application = await Application.findById(id);
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    const previousStatus = application.status;
    const actorRole = normalizeAdminRole(req.user.adminRole);

    // Append to status history; NEVER overwrite history (Amendment 7)
    application.status = newStatus;
    application.statusHistory.push({
      fromStatus: previousStatus,
      toStatus: newStatus,
      changedAt: new Date(),
      changedBy: req.user.id,
      changedByRole: `admin:${actorRole}`,
      reason: reason || 'Administrative intervention',
      internalNotes: internalNotes || ''
    });

    await application.save();

    await recordAudit(req, {
      action: 'ADMIN_APPLICATION_INTERVENTION',
      targetType: 'Application',
      targetId: String(application._id),
      outcome: 'SUCCESS',
      metadata: {
        previousStatus,
        newStatus,
        reason: reason || '',
        internalNotes: internalNotes || ''
      }
    });

    res.json({
      success: true,
      message: `Application transitioned from ${previousStatus} to ${newStatus}.`,
      application
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Candidate Management: Server-side pagination capped at 100, filtering, and role-based redaction.
 */
export async function getAdminCandidates(req, res, next) {
  try {
    const { search, country, verificationStatus, seniority, skills } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      let filtered = [...(inMemoryStore.candidates || [])];
      if (search) {
        const q = search.toLowerCase();
        filtered = filtered.filter(
          (c) =>
            (c.name || '').toLowerCase().includes(q) ||
            (c.title || '').toLowerCase().includes(q) ||
            (c.headline || '').toLowerCase().includes(q)
        );
      }
      if (country) {
        filtered = filtered.filter((c) => (c.country || '').toLowerCase() === country.toLowerCase());
      }
      if (verificationStatus) {
        filtered = filtered.filter((c) => c.verificationStatus === verificationStatus);
      }
      if (seniority) {
        filtered = filtered.filter((c) => (c.seniority || '').toLowerCase() === seniority.toLowerCase());
      }
      if (skills) {
        const skillList = String(skills).split(',').map((s) => s.trim().toLowerCase());
        filtered = filtered.filter((c) =>
          (c.skills || []).some((s) => skillList.includes(s.toLowerCase()))
        );
      }
      const total = filtered.length;
      const paginated = filtered.slice((page - 1) * limit, page * limit);
      const candidates = paginated.map((c) => redactSensitiveFields(c, req.user.adminRole));
      return res.json({
        success: true,
        mode,
        candidates,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      });
    }

    const query = {};
    if (search) {
      const rx = safeRegex(search);
      query.$or = [{ name: rx }, { title: rx }, { headline: rx }];
    }
    if (country) query.country = country;
    if (verificationStatus) query.verificationStatus = verificationStatus;
    if (seniority) query.seniority = seniority;
    if (skills) {
      const skillList = String(skills).split(',').map((s) => s.trim());
      query.skills = { $in: skillList };
    }

    const total = await Candidate.countDocuments(query);
    const rawCandidates = await Candidate.find(query)
      .select('-resumeData -resumeContent -resumeBuffer')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const candidates = rawCandidates.map((c) => redactSensitiveFields(c, req.user.adminRole));
    res.json({
      success: true,
      mode,
      candidates,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminCandidateById(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();
    let candidate = null;

    if (mode === 'in-memory-demo') {
      candidate = inMemoryStore.candidates?.find(
        (c) => String(c._id) === String(id) || String(c.id) === String(id)
      );
    } else {
      candidate = await Candidate.findById(id).select('-resumeData -resumeContent -resumeBuffer');
    }

    if (!candidate) {
      return res.status(404).json({ success: false, message: 'Candidate not found.' });
    }

    res.json({
      success: true,
      mode,
      candidate: redactSensitiveFields(candidate, req.user.adminRole)
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Interview Oversight: Read-only interview monitoring with pagination and status filters.
 */
export async function getAdminInterviews(req, res, next) {
  try {
    const { status, interviewType, search } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      let filtered = [...(inMemoryStore.interviews || [])];
      if (status) {
        filtered = filtered.filter((i) => (i.status || '').toLowerCase() === status.toLowerCase());
      }
      if (interviewType) {
        filtered = filtered.filter((i) => (i.interviewType || '').toLowerCase() === interviewType.toLowerCase());
      }
      if (search) {
        const q = search.toLowerCase();
        filtered = filtered.filter(
          (i) =>
            (i.candidateName || '').toLowerCase().includes(q) ||
            (i.jobTitle || '').toLowerCase().includes(q)
        );
      }
      const total = filtered.length;
      const paginated = filtered.slice((page - 1) * limit, page * limit);
      const interviews = paginated.map((i) => redactSensitiveFields(i, req.user.adminRole));
      return res.json({
        success: true,
        mode,
        interviews,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      });
    }

    const query = {};
    if (status) query.status = status;
    if (interviewType) query.interviewType = interviewType;
    if (search) {
      const rx = safeRegex(search);
      query.$or = [{ candidateName: rx }, { jobTitle: rx }];
    }

    const total = await Interview.countDocuments(query);
    const rawInterviews = await Interview.find(query)
      .sort({ proposedDate: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const interviews = rawInterviews.map((i) => redactSensitiveFields(i, req.user.adminRole));
    res.json({
      success: true,
      mode,
      interviews,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminInterviewById(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();
    let interview = null;

    if (mode === 'in-memory-demo') {
      interview = inMemoryStore.interviews?.find(
        (i) => String(i._id) === String(id) || String(i.id) === String(id)
      );
    } else {
      interview = await Interview.findById(id);
    }

    if (!interview) {
      return res.status(404).json({ success: false, message: 'Interview not found.' });
    }

    res.json({
      success: true,
      mode,
      interview: redactSensitiveFields(interview, req.user.adminRole)
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Email & Notification Monitoring: Honest delivery status reporting without exposing keys or secrets.
 */
export async function getEmailMonitoring(req, res, next) {
  try {
    const mode = getDbMode();
    const configured = isEmailConfigured();

    let logs = [];
    if (mode === 'in-memory-demo') {
      logs = (inMemoryStore.auditLogs || []).filter(
        (l) => l.action?.startsWith('EMAIL_') || l.action?.includes('INVIT')
      );
    } else {
      logs = await AuditLog.find({
        action: { $in: ['EMAIL_DISPATCH', 'ADMIN_INVITATION_SENT', 'ADMIN_BOOTSTRAP'] }
      })
        .sort({ createdAt: -1 })
        .limit(50);
    }

    const summary = {
      providerConfigured: configured,
      provider: configured ? 'Resend' : 'None (Mock / Blocked)',
      deliveryStates: {
        generated: logs.length,
        accepted: configured ? logs.filter((l) => l.outcome === 'SUCCESS' || l.outcome === 'success').length : 0,
        delivered: 0,
        blocked: configured ? 0 : logs.length,
        failed: logs.filter((l) => l.outcome === 'FAILURE' || l.outcome === 'failure').length
      },
      recentEvents: logs.slice(0, 20).map((l) => ({
        id: String(l._id || l.id),
        action: l.action,
        recipient: l.metadata?.recipient || l.details?.email || l.metadata?.targetEmail || '[Internal]',
        status: configured ? 'accepted' : 'blocked',
        timestamp: l.createdAt
      }))
    };

    res.json({
      success: true,
      mode,
      monitoring: summary
    });
  } catch (error) {
    next(error);
  }
}

// ==========================================
// 17. Super Admin Approval Center & Governance
// ==========================================

/**
 * Submit an approval request for an action requiring higher privileges.
 */
export async function createApprovalRequest(req, res, next) {
  try {
    const { action, permission, targetType, targetId, payload, reason } = req.body;
    const requesterId = req.user?._id || req.user?.id;
    const requesterEmail = req.user?.email;
    const requesterName = req.user?.name || 'Administrator';
    const requesterRole = normalizeAdminRole(req.user?.adminRole);

    if (!action || typeof action !== 'string' || !action.trim()) {
      return res.status(400).json({ success: false, message: 'Action name is required.' });
    }
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      return res.status(400).json({ success: false, message: 'Reason for requesting approval is required.' });
    }

    const mode = getDbMode();
    const reqData = {
      requesterId,
      requesterEmail,
      requesterName,
      requesterRole,
      action: action.trim(),
      permission: permission || 'privileged_action',
      targetType: targetType || 'System',
      targetId: targetId || '',
      payload: payload || {},
      reason: reason.trim(),
      status: 'pending',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    };

    let approval = null;
    if (mode === 'in-memory-demo') {
      approval = await inMemoryStore.createApprovalRequest(reqData);
    } else {
      approval = await ApprovalRequest.create(reqData);
    }

    // Notify Super Admin (Owner)
    await notifySuperAdmin({
      type: 'APPROVAL_REQUEST_SUBMITTED',
      title: 'New Privileged Action Approval Request',
      message: `${requesterName} (${requesterRole}) requested approval for ${action}: ${reason}`,
      link: '/admin/approvals'
    });

    await recordAudit(req, {
      action: 'APPROVAL_REQUEST_SUBMITTED',
      targetType: 'ApprovalRequest',
      targetId: String(approval._id || approval.id),
      outcome: 'SUCCESS',
      reason: reason.trim(),
      metadata: {
        action,
        permission,
        targetType,
        targetId
      }
    });

    res.status(201).json({
      success: true,
      message: 'Approval request submitted to Super Admin.',
      approvalRequest: approval
    });
  } catch (error) {
    next(error);
  }
}

/**
 * List approval requests.
 * Super Admin sees all requests with optional status filter.
 * Ordinary admins see only requests they submitted.
 */
export async function listApprovalRequests(req, res, next) {
  try {
    const { status } = req.query;
    const actorRole = normalizeAdminRole(req.user?.adminRole);
    const isSuperAdmin = actorRole === ADMIN_ROLES.SUPER_ADMIN;
    const mode = getDbMode();

    let requests = [];
    if (mode === 'in-memory-demo') {
      const filter = {};
      if (status) filter.status = status;
      if (!isSuperAdmin) filter.requesterId = req.user.id;
      requests = await inMemoryStore.findApprovalRequests(filter);
    } else {
      const query = {};
      if (status) query.status = status;
      if (!isSuperAdmin) query.requesterId = req.user._id || req.user.id;
      requests = await ApprovalRequest.find(query)
        .populate('requesterId', 'name email adminRole')
        .populate('decidedBy', 'name email adminRole')
        .sort({ createdAt: -1 })
        .lean();
    }

    res.json({
      success: true,
      total: requests.length,
      approvalRequests: requests
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get details of a single approval request.
 */
export async function getApprovalRequestById(req, res, next) {
  try {
    const { id } = req.params;
    const actorRole = normalizeAdminRole(req.user?.adminRole);
    const isSuperAdmin = actorRole === ADMIN_ROLES.SUPER_ADMIN;
    const mode = getDbMode();

    let approval = null;
    if (mode === 'in-memory-demo') {
      approval = await inMemoryStore.findApprovalRequestById(id);
    } else {
      approval = await ApprovalRequest.findById(id)
        .populate('requesterId', 'name email adminRole')
        .populate('decidedBy', 'name email adminRole')
        .lean();
    }

    if (!approval) {
      return res.status(404).json({ success: false, message: 'Approval request not found.' });
    }

    const requesterId = String(approval.requesterId?._id || approval.requesterId);
    const userId = String(req.user._id || req.user.id);
    if (!isSuperAdmin && requesterId !== userId) {
      return res.status(403).json({ success: false, message: 'Access denied: not authorized to view this request.' });
    }

    res.json({
      success: true,
      approvalRequest: approval
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Super Admin decides (approves or rejects) an approval request.
 * Strictly Super Admin only.
 * Self-approval is strictly forbidden.
 */
export async function decideApprovalRequest(req, res, next) {
  try {
    const { id } = req.params;
    const { decision, notes } = req.body;
    const actorRole = normalizeAdminRole(req.user?.adminRole);

    if (actorRole !== ADMIN_ROLES.SUPER_ADMIN) {
      return res.status(403).json({
        success: false,
        message: 'Only the platform Super Admin can approve or reject approval requests.'
      });
    }

    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({
        success: false,
        message: "Decision must be either 'approved' or 'rejected'."
      });
    }

    const mode = getDbMode();
    let approval = null;

    if (mode === 'in-memory-demo') {
      approval = await inMemoryStore.findApprovalRequestById(id);
    } else {
      approval = await ApprovalRequest.findById(id);
    }

    if (!approval) {
      return res.status(404).json({ success: false, message: 'Approval request not found.' });
    }

    if (approval.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: `Approval request is already ${approval.status}. Only pending requests can be decided.`
      });
    }

    // Protection: Employees cannot approve their own requests
    const requesterId = String(approval.requesterId?._id || approval.requesterId);
    const deciderId = String(req.user._id || req.user.id);
    if (requesterId === deciderId) {
      return res.status(403).json({
        success: false,
        message: 'Administrators cannot approve their own requests.'
      });
    }

    const decisionAt = new Date();
    const updateData = {
      status: decision,
      decidedBy: deciderId,
      deciderEmail: req.user.email,
      decisionAt,
      decisionNotes: notes || ''
    };

    if (mode === 'in-memory-demo') {
      approval = await inMemoryStore.updateApprovalRequest(id, updateData);
    } else {
      approval = await ApprovalRequest.findByIdAndUpdate(id, { $set: updateData }, { new: true });
    }

    // Record audit event with outcome: 'success' for approved, 'denied' for rejected
    await recordAudit(req, {
      action: decision === 'approved' ? 'APPROVAL_REQUEST_APPROVED' : 'APPROVAL_REQUEST_REJECTED',
      targetType: 'ApprovalRequest',
      targetId: String(approval._id || approval.id),
      outcome: decision === 'approved' ? 'SUCCESS' : 'denied',
      reason: notes || `Super Admin ${decision} the request`,
      previousValue: { status: 'pending' },
      newValue: { status: decision, notes },
      approvalRequestId: String(approval._id || approval.id),
      approvingSuperAdmin: req.user.email,
      metadata: {
        action: approval.action,
        permission: approval.permission,
        requesterEmail: approval.requesterEmail,
        decision
      }
    });

    res.json({
      success: true,
      message: `Approval request successfully ${decision}.`,
      approvalRequest: approval
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Super Admin Activity Dashboard & Real-Time Monitoring.
 * Strictly Super Admin only.
 * Provides live metrics on all admin activity, pending requests, denied actions, and suspensions.
 */
export async function getSuperAdminActivityDashboard(req, res, next) {
  try {
    const actorRole = normalizeAdminRole(req.user?.adminRole);
    if (actorRole !== ADMIN_ROLES.SUPER_ADMIN) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Super Admin Activity Dashboard is restricted to the platform owner.'
      });
    }

    const { adminId, outcome, action, limit = 50 } = req.query;
    const mode = getDbMode();

    let logs = [];
    let pendingApprovalsCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let deniedAttemptsCount = 0;
    let suspendedAdmins = [];
    let pendingInvitations = [];

    if (mode === 'in-memory-demo') {
      logs = inMemoryStore.auditLogs || [];
      const approvals = inMemoryStore.approvalRequests || [];
      pendingApprovalsCount = approvals.filter((a) => a.status === 'pending').length;
      approvedCount = approvals.filter((a) => a.status === 'approved').length;
      rejectedCount = approvals.filter((a) => a.status === 'rejected').length;
      deniedAttemptsCount = logs.filter((l) => String(l.outcome).toLowerCase() === 'denied').length;
      suspendedAdmins = (inMemoryStore.users || []).filter((u) => u.role === 'admin' && u.status === 'suspended');
      pendingInvitations = (inMemoryStore.invitations || []).filter((i) => i.status === 'pending');
    } else {
      const query = {};
      if (adminId) query.actorId = adminId;
      if (outcome) query.outcome = outcome.toLowerCase();
      if (action) query.action = action;

      logs = await AuditLog.find(query).sort({ timestamp: -1 }).limit(parseInt(limit, 10)).lean();
      pendingApprovalsCount = await ApprovalRequest.countDocuments({ status: 'pending' });
      approvedCount = await ApprovalRequest.countDocuments({ status: 'approved' });
      rejectedCount = await ApprovalRequest.countDocuments({ status: 'rejected' });
      deniedAttemptsCount = await AuditLog.countDocuments({ outcome: 'denied' });
      suspendedAdmins = await User.find({ role: 'admin', status: 'suspended' }).select('name email adminRole updatedAt').lean();
      pendingInvitations = await AdminInvitation.find({ status: 'pending' }).select('email role expiresAt createdAt').lean();
    }

    res.json({
      success: true,
      governanceOverview: {
        pendingApprovalsCount,
        approvedCount,
        rejectedCount,
        deniedAttemptsCount,
        totalSuspendedAdmins: suspendedAdmins.length,
        totalPendingInvitations: pendingInvitations.length
      },
      suspendedAdmins,
      pendingInvitations,
      recentActivity: logs
    });
  } catch (error) {
    next(error);
  }
}

