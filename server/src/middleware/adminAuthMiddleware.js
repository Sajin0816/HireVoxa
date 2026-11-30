import { AuditLog } from '../models/AuditLog.js';
import { User } from '../models/User.js';
import { inMemoryStore } from '../services/inMemoryStore.js';
import { getDbMode, isDemoModeAllowed } from '../config/db.js';
import {
  ADMIN_ROLES,
  PERMISSIONS,
  OWNERSHIP_LEVELS,
  normalizeAdminRole,
  hasPermission,
  redactSensitiveFields,
  isPrimaryOwnerUser
} from '../config/permissions.js';

export { ADMIN_ROLES, PERMISSIONS, OWNERSHIP_LEVELS, normalizeAdminRole, hasPermission, redactSensitiveFields, isPrimaryOwnerUser };

/**
 * Ensures user has an active platform admin role via live database check on EVERY request.
 * Completely ignores stale or forged role/adminRole claims inside JWT token payloads.
 * Suspended or demoted accounts are immediately rejected on the very next request.
 */
export const requireAdmin = async (req, res, next) => {
  // P7: Platform administrative routes accept ONLY Authorization: Bearer <token>.
  // Session cookies are strictly ignored for administrative routes to eliminate cross-site request forgery.
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const error = 'Access denied: Administrative endpoints require an explicit Authorization Bearer token. Cookie authentication is not accepted.';
    return res.status(401).json({ success: false, error, message: error });
  }

  if (!req.user || !req.user.id) {
    const error = 'Access denied: platform administration privileges required.';
    return res.status(403).json({ success: false, error, message: error });
  }

  try {
    const mode = getDbMode();
    let liveUser = null;

    if (mode === 'mongodb') {
      liveUser = await User.findById(req.user.id).select('status role adminRole email name isPrimaryOwner tokenVersion');
    } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
      liveUser = inMemoryStore.users?.find(
        (u) => String(u._id) === String(req.user.id) || String(u.id) === String(req.user.id)
      );
    } else {
      return res.status(503).json({
        success: false,
        error: 'Database service unavailable. Demo mode is disabled in this environment.'
      });
    }

    if (!liveUser) {
      const error = 'Access denied: platform administration privileges required.';
      return res.status(403).json({ success: false, error, message: error });
    }

    // Live role validation: ignore JWT claim; verify authoritative database role
    if (liveUser.role !== 'admin') {
      const error = 'Access denied: platform administration privileges required.';
      return res.status(403).json({ success: false, error, message: error });
    }

    // Live status validation: suspended accounts are immediately rejected
    if (liveUser.status === 'suspended') {
      const error = 'Admin account is suspended. Access revoked.';
      return res.status(403).json({ success: false, error, message: error });
    }

    const normalizedRole = normalizeAdminRole(liveUser.adminRole);
    if (!normalizedRole) {
      const error = 'Access denied: unrecognized administrator role.';
      return res.status(403).json({ success: false, error, message: error });
    }

    // Bind authoritative live database attributes to request
    req.user.role = liveUser.role;
    req.user.adminRole = normalizedRole;
    req.user.status = liveUser.status;
    const isOwner = await isPrimaryOwnerUser(liveUser);
    req.user.isPrimaryOwner = Boolean(liveUser.isPrimaryOwner || isOwner);
    req.adminUser = liveUser;

    next();
  } catch (err) {
    console.error('[Admin Auth Error] Failed live database verification:', err.message);
    return res.status(500).json({
      success: false,
      error: 'Authentication verification failure.'
    });
  }
};

/**
 * Enforces fine-grained, table-driven permission requirements on administrative routes.
 * Supports single or multiple required permissions (grants access if user holds ANY of the listed permissions).
 */
export const requirePermission = (...requiredPermissions) => {
  return async (req, res, next) => {
    if (!req.user || req.user.role !== 'admin') {
      const error = 'Access denied: platform administration privileges required.';
      return res.status(403).json({ success: false, error, message: error });
    }

    if (req.user.status === 'suspended') {
      const error = 'Admin account is suspended. Access revoked.';
      return res.status(403).json({ success: false, error, message: error });
    }

    const currentAdminRole = req.user.adminRole;
    const hasAny = requiredPermissions.some((p) => hasPermission(currentAdminRole, p));
    if (hasAny) {
      return next();
    }

    // Check if an approved ApprovalRequest override was supplied
    const approvalId = req.headers['x-approval-request-id'] || req.body?.approvalRequestId || req.query?.approvalRequestId;
    if (approvalId) {
      try {
        const { validateApprovalForExecution } = await import('../services/adminGovernanceService.js');
        const validation = await validateApprovalForExecution({
          approvalRequestId: approvalId,
          user: req.user,
          action: req.body?.action || req.method,
          targetType: req.body?.targetType,
          targetId: req.params?.id || req.body?.targetId
        });
        if (validation.valid) {
          req.approvalRequest = validation.approval;
          return next();
        }
      } catch (err) {
        console.error('[Approval Override Error]', err.message);
      }
    }

    let error = `Access denied: action requires ${requiredPermissions.map((p) => `'${p}'`).join(' or ')} administrative permission. Super Admin approval is required.`;
    if (currentAdminRole === ADMIN_ROLES.ANALYST) {
      error = `Access denied: Read-only Analysts cannot perform write/mutation operations. Requires ${requiredPermissions.map((p) => `'${p}'`).join(' or ')} permission. Super Admin approval is required.`;
    }

    // Log unauthorized access attempt in append-only audit trail
    logAdminAction({
      req,
      action: 'UNAUTHORIZED_ACCESS_ATTEMPT',
      targetType: 'System',
      targetId: req.params?.id || '',
      outcome: 'denied',
      reason: error,
      details: {
        requiredPermissions,
        path: req.originalUrl || req.path,
        method: req.method
      }
    });

    // Asynchronously notify Super Admin
    import('../services/adminGovernanceService.js').then(({ notifySuperAdmin }) => {
      notifySuperAdmin({
        type: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        title: 'Unauthorized Action Blocked',
        message: `${req.user.name || req.user.email} (${currentAdminRole}) attempted action requiring ${requiredPermissions.join(', ')} on ${req.method} ${req.path}`,
        link: '/admin/audit-logs'
      }).catch(() => {});
    }).catch(() => {});

    return res.status(403).json({
      success: false,
      error,
      message: error,
      requiresApproval: true,
      requiredPermissions,
      canRequestApproval: true
    });
  };
};

/**
 * Backward-compatible role-based guard mapping to canonical roles.
 */
export const requireAdminRole = (...allowedRoles) => {
  const normalizedAllowed = allowedRoles.map((r) => normalizeAdminRole(r)).filter(Boolean);

  return (req, res, next) => {
    if (!req.user || req.user.role !== 'admin') {
      const error = 'Access denied: platform administration privileges required.';
      return res.status(403).json({ success: false, error, message: error });
    }

    const currentAdminRole = req.user.adminRole;
    if (!normalizedAllowed.includes(currentAdminRole)) {
      const error = `Access denied: action requires [${allowedRoles.join(' or ')}] administrative permissions.`;
      return res.status(403).json({ success: false, error, message: error });
    }

    next();
  };
};

/**
 * Restricts state-mutating operations for read-only Analysts.
 */
export const requireAdminWrite = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    const error = 'Access denied: platform administration privileges required.';
    return res.status(403).json({ success: false, error, message: error });
  }

  const currentAdminRole = req.user.adminRole;
  if (currentAdminRole === ADMIN_ROLES.ANALYST) {
    const error = 'Access denied: Read-only Analysts cannot perform state-mutating operations.';
    return res.status(403).json({ success: false, error, message: error });
  }

  next();
};

/**
 * Enforces that only the verified Primary Owner can perform the operation.
 * Additional Super Admins, subordinate administrators, and unauthorized accounts are strictly blocked.
 */
export const requirePrimaryOwner = async (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    const error = 'Access denied: platform administration privileges required.';
    return res.status(403).json({ success: false, error, message: error });
  }

  if (req.user.status === 'suspended') {
    const error = 'Admin account is suspended. Access revoked.';
    return res.status(403).json({ success: false, error, message: error });
  }

  const isOwner = req.user.isPrimaryOwner || (await isPrimaryOwnerUser(req.adminUser || req.user));
  if (!isOwner) {
    const error = 'Access denied: Primary Owner authorization required. Additional Super Admins cannot perform this action.';
    await logAdminAction({
      req,
      action: 'UNAUTHORIZED_PRIMARY_OWNER_ACCESS',
      targetType: 'System',
      outcome: 'denied',
      reason: error,
      details: {
        path: req.originalUrl || req.path,
        method: req.method,
        actorEmail: req.user.email,
        actorAdminRole: req.user.adminRole
      }
    });

    return res.status(403).json({
      success: false,
      error,
      message: error
    });
  }

  next();
};

/**
 * Append-only audit logger for administrative actions.
 * Safely strips secrets, passwords, and tokens.
 */
export const logAdminAction = async ({
  req,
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
}) => {
  try {
    const actorId = req?.user?.id || req?.user?._id || 'system';
    const actorEmail = req?.user?.email || 'system@gitnexus.internal';
    const actorRole = req?.user?.adminRole || req?.user?.role || 'system';

    // Deep sanitize details object: remove passwords, tokens, cookies
    const cleanDetails = { ...details };
    delete cleanDetails.password;
    delete cleanDetails.token;
    delete cleanDetails.tokenHash;
    delete cleanDetails.authorization;
    delete cleanDetails.cookie;

    const logEntry = {
      actorId: String(actorId),
      actorEmail: String(actorEmail),
      actorRole: String(actorRole),
      action: String(action),
      targetType: String(targetType || 'System'),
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
      await AuditLog.create(logEntry);
    } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
      await inMemoryStore.createAuditLog(logEntry);
    }
  } catch (err) {
    console.error('[Admin Audit Log Error] Failed to write audit event:', err.message);
  }
};
