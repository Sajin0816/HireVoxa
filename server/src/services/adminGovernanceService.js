import { getDbMode, isDemoModeAllowed } from '../config/db.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { ApprovalRequest } from '../models/ApprovalRequest.js';
import { inMemoryStore } from './inMemoryStore.js';
import { createNotificationEvent } from '../controllers/notificationController.js';
import {
  ADMIN_ROLES,
  SUPER_ADMIN_MONGO_CRITERIA,
  isSuperAdminUser,
  normalizeAdminRole
} from '../config/permissions.js';

/**
 * Finds the primary active Super Admin (Platform Owner).
 */
export async function findActiveSuperAdmin() {
  const mode = getDbMode();
  if (mode === 'in-memory-demo') {
    return inMemoryStore.users?.find(
      (u) => isSuperAdminUser(u) && (u.status || 'active') === 'active'
    ) || null;
  }

  return await User.findOne({
    ...SUPER_ADMIN_MONGO_CRITERIA,
    status: 'active'
  }).sort({ createdAt: 1 });
}

/**
 * Dispatches an in-app notification to the active Super Admin (Owner).
 */
export async function notifySuperAdmin({ type, title, message, link = '/admin/approvals' }) {
  try {
    const superAdmin = await findActiveSuperAdmin();
    if (!superAdmin) return null;

    const superAdminId = String(superAdmin._id || superAdmin.id);
    return await createNotificationEvent({
      recipientUserId: superAdminId,
      recipientRole: 'admin',
      type,
      title,
      message,
      link
    });
  } catch (err) {
    console.error('[Admin Governance] Failed to dispatch Super Admin notification:', err.message);
    return null;
  }
}

/**
 * Records an immutable administrative audit entry with before/after state and approval linking.
 */
export async function recordGovernanceAudit({
  req,
  actor,
  action,
  targetType,
  targetId = '',
  outcome = 'success',
  reason = '',
  previousValue = null,
  newValue = null,
  approvalRequestId = '',
  approvingSuperAdmin = '',
  details = {}
}) {
  try {
    const actorId = actor?._id || actor?.id || req?.user?._id || req?.user?.id || 'system';
    const actorEmail = actor?.email || req?.user?.email || 'system@gitnexus.internal';
    const actorRole = actor?.adminRole || req?.user?.adminRole || 'system';

    const cleanDetails = { ...details };
    delete cleanDetails.password;
    delete cleanDetails.token;
    delete cleanDetails.tokenHash;
    delete cleanDetails.authorization;
    delete cleanDetails.cookie;

    const auditPayload = {
      actorId: String(actorId),
      actorEmail: String(actorEmail),
      actorRole: String(actorRole),
      action: String(action),
      targetType: String(targetType),
      targetId: String(targetId || ''),
      outcome: String(outcome),
      reason: String(reason || ''),
      previousValue: previousValue ? JSON.parse(JSON.stringify(previousValue)) : null,
      newValue: newValue ? JSON.parse(JSON.stringify(newValue)) : null,
      approvalRequestId: String(approvalRequestId || ''),
      approvingSuperAdmin: String(approvingSuperAdmin || ''),
      details: cleanDetails,
      ipAddress: req?.ip || req?.socket?.remoteAddress || '127.0.0.1',
      userAgent: req?.headers?.['user-agent'] || 'internal',
      timestamp: new Date()
    };

    const mode = getDbMode();
    if (mode === 'mongodb') {
      return await AuditLog.create(auditPayload);
    } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
      return await inMemoryStore.createAuditLog(auditPayload);
    }
  } catch (err) {
    console.error('[Admin Governance Audit Error] Failed to write audit event:', err.message);
  }
}

/**
 * Validates whether a specific action is authorized via an approved, non-expired ApprovalRequest.
 */
export async function validateApprovalForExecution({
  approvalRequestId,
  user,
  action,
  targetType,
  targetId = ''
}) {
  if (!approvalRequestId) {
    return { valid: false, error: 'Approval request ID is required for privileged override.' };
  }

  const mode = getDbMode();
  let approval = null;

  if (mode === 'in-memory-demo') {
    approval = await inMemoryStore.findApprovalRequestById(approvalRequestId);
  } else {
    approval = await ApprovalRequest.findById(approvalRequestId);
  }

  if (!approval) {
    return { valid: false, error: 'Approval request record not found.' };
  }

  if (approval.status !== 'approved') {
    return {
      valid: false,
      error: `Approval request is ${approval.status}. Only 'approved' requests may be executed.`
    };
  }

  if (new Date() > new Date(approval.expiresAt)) {
    approval.status = 'expired';
    if (mode !== 'in-memory-demo') await approval.save();
    return { valid: false, error: 'Approval request has expired. A new request must be submitted.' };
  }

  // Ensure action and target match
  if (approval.action !== action) {
    return {
      valid: false,
      error: `Approval was granted for action '${approval.action}', not '${action}'.`
    };
  }

  if (targetType && approval.targetType !== targetType) {
    return {
      valid: false,
      error: `Approval was granted for target '${approval.targetType}', not '${targetType}'.`
    };
  }

  if (targetId && approval.targetId && String(approval.targetId) !== String(targetId)) {
    return {
      valid: false,
      error: `Approval was granted for resource '${approval.targetId}', not '${targetId}'.`
    };
  }

  // Authorization check: requester or Super Admin can execute
  const userId = String(user._id || user.id);
  const requesterId = String(approval.requesterId);
  const isSuperAdmin = normalizeAdminRole(user.adminRole) === ADMIN_ROLES.SUPER_ADMIN;

  if (userId !== requesterId && !isSuperAdmin) {
    return {
      valid: false,
      error: 'Only the original requester or a Super Admin may execute this approved action.'
    };
  }

  return { valid: true, approval };
}

/**
 * Transitions an approved ApprovalRequest to 'executed' status.
 */
export async function markApprovalExecuted({ approvalId, executedBy, executionResult = {} }) {
  const mode = getDbMode();
  const updateData = {
    status: 'executed',
    executedAt: new Date()
  };

  let updated = null;
  if (mode === 'in-memory-demo') {
    updated = await inMemoryStore.updateApprovalRequest(approvalId, updateData);
  } else {
    updated = await ApprovalRequest.findByIdAndUpdate(approvalId, { $set: updateData }, { new: true });
  }

  if (updated) {
    await recordGovernanceAudit({
      actor: executedBy,
      action: 'PRIVILEGED_ACTION_EXECUTED',
      targetType: updated.targetType,
      targetId: updated.targetId,
      outcome: 'success',
      reason: `Executed under Super Admin approval: ${updated.reason}`,
      approvalRequestId: String(updated._id || updated.id),
      approvingSuperAdmin: updated.deciderEmail || 'super_admin',
      details: {
        action: updated.action,
        permission: updated.permission,
        executionResult
      }
    });
  }

  return updated;
}
