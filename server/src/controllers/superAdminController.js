import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { getDbMode, isDemoModeAllowed, getDbName } from '../config/db.js';
import { User } from '../models/User.js';
import { AdminInvitation } from '../models/AdminInvitation.js';
import { AuditLog } from '../models/AuditLog.js';
import { inMemoryStore } from '../services/inMemoryStore.js';
import {
  ADMIN_ROLES,
  PERMISSIONS,
  SUPER_ADMIN_MONGO_CRITERIA,
  isSuperAdminUser,
  isPrimaryOwnerUser
} from '../config/permissions.js';
import { logAdminAction } from '../middleware/adminAuthMiddleware.js';
import { resolveFrontendBaseUrl, isEmailConfigured } from '../config/email.js';
import { sendAdminInvitationEmail } from '../services/emailService.js';

/**
 * List all Super Admins, pending invitations, and governance audit history.
 * Restricted strictly to the verified Primary Owner.
 */
export async function listSuperAdmins(req, res, next) {
  try {
    const mode = getDbMode();
    let superAdmins = [];
    let invitations = [];
    let auditLogs = [];

    if (mode === 'mongodb') {
      const docs = await User.find(SUPER_ADMIN_MONGO_CRITERIA)
        .select('name email role adminRole status isPrimaryOwner createdAt failedLoginAttempts lockoutUntil suspendedReason suspendedAt')
        .sort({ createdAt: 1 })
        .lean();

      for (const doc of docs) {
        const isOwner = await isPrimaryOwnerUser(doc);
        superAdmins.push({
          id: String(doc._id),
          _id: String(doc._id),
          name: doc.name,
          email: doc.email,
          role: doc.role,
          adminRole: doc.adminRole,
          status: doc.status,
          isPrimaryOwner: Boolean(doc.isPrimaryOwner || isOwner),
          isLocked: Boolean(doc.lockoutUntil && new Date(doc.lockoutUntil) > new Date()),
          createdAt: doc.createdAt,
          suspendedReason: doc.suspendedReason || ''
        });
      }

      invitations = await AdminInvitation.find({ role: ADMIN_ROLES.SUPER_ADMIN })
        .select('email role status expiresAt invitedBy inviterEmail createdAt acceptedAt revokedAt revokedReason')
        .sort({ createdAt: -1 })
        .lean();

      auditLogs = await AuditLog.find({
        action: {
          $in: [
            'SUPER_ADMIN_INVITED',
            'SUPER_ADMIN_INVITATION_RESENT',
            'SUPER_ADMIN_INVITATION_REVOKED',
            'SUPER_ADMIN_INVITATION_ACCEPTED',
            'SUPER_ADMIN_REVOKED',
            'PRIMARY_OWNERSHIP_TRANSFERRED',
            'UNAUTHORIZED_PRIMARY_OWNER_ACCESS'
          ]
        }
      })
        .sort({ timestamp: -1 })
        .limit(50)
        .lean();
    } else {
      const users = (inMemoryStore.users || []).filter((u) => isSuperAdminUser(u));
      for (const u of users) {
        const isOwner = await isPrimaryOwnerUser(u);
        superAdmins.push({
          id: String(u._id || u.id),
          _id: String(u._id || u.id),
          name: u.name,
          email: u.email,
          role: u.role,
          adminRole: u.adminRole,
          status: u.status || 'active',
          isPrimaryOwner: Boolean(u.isPrimaryOwner || isOwner),
          isLocked: false,
          createdAt: u.createdAt || new Date(),
          suspendedReason: u.suspendedReason || ''
        });
      }

      invitations = (inMemoryStore.adminInvitations || []).filter(
        (i) => i.role === ADMIN_ROLES.SUPER_ADMIN
      );

      auditLogs = (inMemoryStore.auditLogs || []).filter((l) =>
        [
          'SUPER_ADMIN_INVITED',
          'SUPER_ADMIN_INVITATION_RESENT',
          'SUPER_ADMIN_INVITATION_REVOKED',
          'SUPER_ADMIN_INVITATION_ACCEPTED',
          'SUPER_ADMIN_REVOKED',
          'PRIMARY_OWNERSHIP_TRANSFERRED',
          'UNAUTHORIZED_PRIMARY_OWNER_ACCESS'
        ].includes(l.action)
      );
    }

    const primaryOwner = superAdmins.find((a) => a.isPrimaryOwner) || null;

    return res.status(200).json({
      success: true,
      primaryOwner,
      superAdmins,
      invitations,
      auditLogs
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Invite an Additional Super Admin.
 * Requires Primary Owner password re-entry.
 * Single-use 32-byte cryptographic token with 48-hour expiration.
 */
export async function inviteSuperAdmin(req, res, next) {
  try {
    const { email, name, ownerPassword } = req.body;
    const mode = getDbMode();

    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ success: false, message: 'Valid recipient email is required.' });
    }
    const normalizedEmail = email.trim().toLowerCase();

    if (!ownerPassword || typeof ownerPassword !== 'string') {
      return res.status(401).json({
        success: false,
        message: 'Primary Owner password confirmation required to invite an Additional Super Admin.'
      });
    }

    // Verify Primary Owner authentication
    let isMatch = false;
    if (mode === 'mongodb') {
      const ownerUser = await User.findById(req.user.id);
      isMatch = ownerUser && (await ownerUser.comparePassword(ownerPassword));
    } else {
      const ownerUser = inMemoryStore.users?.find(
        (u) => String(u._id) === String(req.user.id) || String(u.id) === String(req.user.id)
      );
      isMatch = ownerUser && bcrypt.compareSync(ownerPassword, ownerUser.password);
    }

    if (!isMatch) {
      await logAdminAction({
        req,
        action: 'SUPER_ADMIN_INVITE_FAILED',
        targetType: 'User',
        outcome: 'denied',
        reason: 'Invalid Primary Owner password confirmation during Super Admin invitation attempt.',
        details: { targetEmail: normalizedEmail }
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid Primary Owner password confirmation.'
      });
    }

    // Check if recipient already has an account
    let existingUser = null;
    if (mode === 'mongodb') {
      existingUser = await User.findOne({ email: normalizedEmail });
    } else {
      existingUser = inMemoryStore.users?.find((u) => (u.email || '').toLowerCase() === normalizedEmail);
    }

    if (existingUser) {
      if (existingUser.role === 'admin' && isSuperAdminUser(existingUser)) {
        return res.status(400).json({
          success: false,
          message: 'An administrator with this email is already a Super Admin.'
        });
      }
      return res.status(400).json({
        success: false,
        message: 'This email is already associated with an existing platform account.'
      });
    }

    // Duplicate pending invitation check
    let existingPending = null;
    if (mode === 'mongodb') {
      existingPending = await AdminInvitation.findOne({
        email: normalizedEmail,
        status: 'pending',
        expiresAt: { $gt: new Date() }
      });
    } else {
      existingPending = (inMemoryStore.adminInvitations || []).find(
        (i) => i.email === normalizedEmail && i.status === 'pending' && new Date(i.expiresAt) > new Date()
      );
    }

    if (existingPending) {
      return res.status(400).json({
        success: false,
        message: 'An active invitation for this email address is already pending. Resend or revoke the existing invitation.'
      });
    }

    // Cryptographic token generation: 32 bytes (256 bits) of entropy
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresHours = 48;
    const expiresAt = new Date(Date.now() + expiresHours * 60 * 60 * 1000);

    let invitation = null;
    if (mode === 'mongodb') {
      // Invalidate any old revoked/expired invitations
      await AdminInvitation.updateMany(
        { email: normalizedEmail, status: 'pending' },
        { $set: { status: 'revoked', revokedAt: new Date(), revokedReason: 'Superseded by new invitation' } }
      );

      invitation = await AdminInvitation.create({
        email: normalizedEmail,
        role: ADMIN_ROLES.SUPER_ADMIN,
        tokenHash,
        expiresAt,
        status: 'pending',
        invitedBy: req.user.id,
        inviterEmail: req.user.email
      });
    } else {
      invitation = await inMemoryStore.createAdminInvitation({
        email: normalizedEmail,
        role: ADMIN_ROLES.SUPER_ADMIN,
        tokenHash,
        expiresAt,
        status: 'pending',
        invitedBy: req.user.id,
        inviterEmail: req.user.email
      });
    }

    const frontendBase = resolveFrontendBaseUrl();
    const inviteUrl = `${frontendBase}/accept-invitation#token=${rawToken}`;

    // Email Delivery: Attempt dispatch via configured provider (SMTP / Resend / test transport)
    const emailResult = await sendAdminInvitationEmail({
      email: normalizedEmail,
      role: ADMIN_ROLES.SUPER_ADMIN,
      inviteUrl,
      inviterEmail: req.user.email,
      expiresHours
    });

    let deliveryStatus = 'blocked';
    let deliveryError = '';
    let message = 'email provider not configured; invitation NOT delivered';

    if (emailResult.success) {
      deliveryStatus = 'delivered';
      message = `Super Admin invitation successfully dispatched to ${normalizedEmail}.`;
    } else if (emailResult.tier === 'blocked') {
      deliveryStatus = 'blocked';
      deliveryError = emailResult.error || 'Email provider not configured';
      message = 'email provider not configured; invitation NOT delivered';
    } else {
      deliveryStatus = 'failed';
      deliveryError = emailResult.error || 'Failed to dispatch email';
      message = `Super Admin invitation created, but email delivery failed: ${deliveryError}`;
    }

    if (mode === 'mongodb') {
      invitation.deliveryStatus = deliveryStatus;
      invitation.deliveryError = deliveryError;
      if (deliveryStatus === 'delivered') {
        invitation.status = 'delivered';
        invitation.lastDeliveredAt = new Date();
      }
      await invitation.save();
    } else {
      await inMemoryStore.updateAdminInvitation(invitation._id || invitation.id, {
        deliveryStatus,
        deliveryError,
        status: deliveryStatus === 'delivered' ? 'delivered' : 'pending',
        lastDeliveredAt: deliveryStatus === 'delivered' ? new Date() : null
      });
    }

    // Append-only audit logging
    await logAdminAction({
      req,
      action: 'SUPER_ADMIN_INVITED',
      targetType: 'AdminInvitation',
      targetId: String(invitation._id || invitation.id),
      outcome: 'success',
      reason: 'Additional Super Admin invitation dispatched by Primary Owner.',
      details: {
        recipientEmail: normalizedEmail,
        recipientName: name || '',
        deliveryStatus,
        deliveryError: deliveryError || undefined,
        expiresAt
      }
    });

    return res.status(201).json({
      success: true,
      message,
      deliveryStatus,
      deliveryError: deliveryError || undefined,
      invitation: {
        id: String(invitation._id || invitation.id),
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        deliveryStatus: invitation.deliveryStatus,
        deliveryError: invitation.deliveryError,
        expiresAt: invitation.expiresAt
      },
      inviteUrl: (process.env.NODE_ENV !== 'production' && getDbName() === 'hirevoxa_qa') ? inviteUrl : undefined
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Resend a Super Admin invitation.
 * Invalidates old token and generates fresh single-use cryptographic token with 48h expiry.
 */
export async function resendSuperAdminInvitation(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    let invitation = null;
    if (mode === 'mongodb') {
      invitation = await AdminInvitation.findById(id);
    } else {
      invitation = (inMemoryStore.adminInvitations || []).find((i) => String(i._id || i.id) === String(id));
    }

    if (!invitation || invitation.role !== ADMIN_ROLES.SUPER_ADMIN) {
      return res.status(404).json({ success: false, message: 'Super Admin invitation not found.' });
    }

    if (invitation.status === 'accepted') {
      return res.status(400).json({ success: false, message: 'Invitation has already been accepted.' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

    invitation.tokenHash = tokenHash;
    invitation.expiresAt = expiresAt;
    invitation.status = 'pending';
    invitation.attemptCount = 0;
    invitation.revokedAt = null;
    invitation.revokedReason = '';

    if (mode === 'mongodb') {
      await invitation.save();
    }

    const frontendBase = resolveFrontendBaseUrl();
    const inviteUrl = `${frontendBase}/accept-invitation#token=${rawToken}`;

    // Email Delivery: Attempt dispatch via configured provider (SMTP / Resend / test transport)
    const emailResult = await sendAdminInvitationEmail({
      email: invitation.email,
      role: ADMIN_ROLES.SUPER_ADMIN,
      inviteUrl,
      inviterEmail: req.user.email,
      expiresHours: 48,
      resend: true
    });

    let deliveryStatus = 'blocked';
    let deliveryError = '';
    let message = 'email provider not configured; invitation NOT delivered';

    if (emailResult.success) {
      deliveryStatus = 'delivered';
      message = `Invitation resent successfully to ${invitation.email}.`;
    } else if (emailResult.tier === 'blocked') {
      deliveryStatus = 'blocked';
      deliveryError = emailResult.error || 'Email provider not configured';
      message = 'email provider not configured; invitation NOT delivered';
    } else {
      deliveryStatus = 'failed';
      deliveryError = emailResult.error || 'Failed to dispatch email';
      message = `Invitation refreshed, but email delivery failed: ${deliveryError}`;
    }

    invitation.deliveryStatus = deliveryStatus;
    invitation.deliveryError = deliveryError;
    if (deliveryStatus === 'delivered') {
      invitation.status = 'delivered';
      invitation.lastDeliveredAt = new Date();
    } else {
      invitation.status = 'pending';
    }

    if (mode === 'mongodb') {
      await invitation.save();
    } else {
      await inMemoryStore.updateAdminInvitation(invitation._id || invitation.id, {
        deliveryStatus,
        deliveryError,
        status: invitation.status,
        lastDeliveredAt: invitation.lastDeliveredAt
      });
    }

    await logAdminAction({
      req,
      action: 'SUPER_ADMIN_INVITATION_RESENT',
      targetType: 'AdminInvitation',
      targetId: String(invitation._id || invitation.id),
      outcome: 'success',
      reason: 'Super Admin invitation refreshed with new cryptographic token.',
      details: {
        email: invitation.email,
        deliveryStatus,
        deliveryError: deliveryError || undefined,
        expiresAt
      }
    });

    return res.status(200).json({
      success: true,
      message,
      deliveryStatus,
      deliveryError: deliveryError || undefined,
      invitation: {
        id: String(invitation._id || invitation.id),
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        deliveryStatus: invitation.deliveryStatus,
        deliveryError: invitation.deliveryError,
        expiresAt: invitation.expiresAt
      },
      inviteUrl: (process.env.NODE_ENV !== 'production' && getDbName() === 'hirevoxa_qa') ? inviteUrl : undefined
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Revoke a pending Super Admin invitation.
 */
export async function revokeSuperAdminInvitation(req, res, next) {
  try {
    const { id } = req.params;
    const mode = getDbMode();

    let invitation = null;
    if (mode === 'mongodb') {
      invitation = await AdminInvitation.findById(id);
    } else {
      invitation = (inMemoryStore.adminInvitations || []).find((i) => String(i._id || i.id) === String(id));
    }

    if (!invitation || invitation.role !== ADMIN_ROLES.SUPER_ADMIN) {
      return res.status(404).json({ success: false, message: 'Super Admin invitation not found.' });
    }

    if (invitation.status === 'accepted') {
      return res.status(400).json({ success: false, message: 'Cannot revoke an already accepted invitation.' });
    }

    invitation.status = 'revoked';
    invitation.revokedAt = new Date();
    invitation.revokedReason = 'Revoked by Primary Owner';

    if (mode === 'mongodb') {
      await invitation.save();
    }

    await logAdminAction({
      req,
      action: 'SUPER_ADMIN_INVITATION_REVOKED',
      targetType: 'AdminInvitation',
      targetId: String(invitation._id || invitation.id),
      outcome: 'success',
      reason: 'Super Admin invitation revoked by Primary Owner.',
      details: { email: invitation.email }
    });

    return res.status(200).json({
      success: true,
      message: `Invitation for ${invitation.email} has been revoked.`
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Revoke Additional Super Admin access (suspends account and immediately invalidates active sessions).
 * The Primary Owner CANNOT be revoked or suspended.
 */
export async function revokeSuperAdminAccess(req, res, next) {
  try {
    const { id } = req.params;
    const { ownerPassword, reason } = req.body;
    const mode = getDbMode();

    if (!ownerPassword || typeof ownerPassword !== 'string') {
      return res.status(401).json({
        success: false,
        message: 'Primary Owner password confirmation required to revoke a Super Admin.'
      });
    }

    // Verify Primary Owner authentication
    let isMatch = false;
    if (mode === 'mongodb') {
      const ownerUser = await User.findById(req.user.id);
      isMatch = ownerUser && (await ownerUser.comparePassword(ownerPassword));
    } else {
      const ownerUser = inMemoryStore.users?.find(
        (u) => String(u._id) === String(req.user.id) || String(u.id) === String(req.user.id)
      );
      isMatch = ownerUser && bcrypt.compareSync(ownerPassword, ownerUser.password);
    }

    if (!isMatch) {
      await logAdminAction({
        req,
        action: 'SUPER_ADMIN_REVOCATION_FAILED',
        targetType: 'User',
        targetId: id,
        outcome: 'denied',
        reason: 'Invalid Primary Owner password confirmation during Super Admin revocation attempt.'
      });
      return res.status(401).json({ success: false, message: 'Invalid Primary Owner password confirmation.' });
    }

    let targetUser = null;
    if (mode === 'mongodb') {
      targetUser = await User.findById(id);
    } else {
      targetUser = inMemoryStore.users?.find((u) => String(u._id || u.id) === String(id));
    }

    if (!targetUser || targetUser.role !== 'admin' || !isSuperAdminUser(targetUser)) {
      return res.status(404).json({ success: false, message: 'Super Admin account not found.' });
    }

    // Protection: Primary Owner CANNOT be revoked
    const isTargetOwner = await isPrimaryOwnerUser(targetUser);
    if (isTargetOwner) {
      await logAdminAction({
        req,
        action: 'UNAUTHORIZED_PRIMARY_OWNER_REVOCATION_ATTEMPT',
        targetType: 'User',
        targetId: id,
        outcome: 'denied',
        reason: 'Attempted to revoke Primary Owner account. Action strictly prohibited.'
      });
      return res.status(403).json({
        success: false,
        message: 'The Primary Owner cannot be revoked or suspended.'
      });
    }

    targetUser.status = 'suspended';
    targetUser.suspendedReason = reason || 'Revoked by Primary Owner';
    targetUser.suspendedAt = new Date();
    // Immediate session invalidation via tokenVersion bump
    targetUser.tokenVersion = (targetUser.tokenVersion || 0) + 1;

    if (mode === 'mongodb') {
      await targetUser.save();
    }

    await logAdminAction({
      req,
      action: 'SUPER_ADMIN_REVOKED',
      targetType: 'User',
      targetId: id,
      outcome: 'success',
      reason: targetUser.suspendedReason,
      details: {
        targetEmail: targetUser.email,
        revokedBy: req.user.email
      }
    });

    return res.status(200).json({
      success: true,
      message: `Super Admin access for ${targetUser.email} has been revoked. All active sessions terminated.`
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Transfer platform ownership to another active Super Admin.
 * High-security workflow requiring Primary Owner password confirmation and explicit phrase.
 */
export async function transferPlatformOwnership(req, res, next) {
  try {
    const { successorId, ownerPassword, confirmationPhrase } = req.body;
    const mode = getDbMode();

    const REQUIRED_PHRASE = 'CONFIRM_TRANSFER_PLATFORM_OWNERSHIP';
    if (confirmationPhrase !== REQUIRED_PHRASE) {
      return res.status(400).json({
        success: false,
        message: `Confirmation phrase mismatch. Must type '${REQUIRED_PHRASE}'.`
      });
    }

    if (!ownerPassword || typeof ownerPassword !== 'string') {
      return res.status(401).json({
        success: false,
        message: 'Primary Owner password confirmation required for ownership transfer.'
      });
    }

    if (String(successorId) === String(req.user.id)) {
      return res.status(400).json({
        success: false,
        message: 'Cannot transfer platform ownership to yourself.'
      });
    }

    // Verify Primary Owner authentication
    let currentOwner = null;
    let isMatch = false;
    if (mode === 'mongodb') {
      currentOwner = await User.findById(req.user.id);
      isMatch = currentOwner && (await currentOwner.comparePassword(ownerPassword));
    } else {
      currentOwner = inMemoryStore.users?.find(
        (u) => String(u._id) === String(req.user.id) || String(u.id) === String(req.user.id)
      );
      isMatch = currentOwner && bcrypt.compareSync(ownerPassword, currentOwner.password);
    }

    if (!isMatch) {
      await logAdminAction({
        req,
        action: 'OWNERSHIP_TRANSFER_FAILED',
        targetType: 'User',
        outcome: 'denied',
        reason: 'Invalid Primary Owner password confirmation during ownership transfer attempt.'
      });
      return res.status(401).json({ success: false, message: 'Invalid Primary Owner password confirmation.' });
    }

    // Verify successor eligibility
    let successor = null;
    if (mode === 'mongodb') {
      successor = await User.findById(successorId);
    } else {
      successor = inMemoryStore.users?.find((u) => String(u._id || u.id) === String(successorId));
    }

    if (!successor || successor.role !== 'admin' || !isSuperAdminUser(successor)) {
      return res.status(400).json({
        success: false,
        message: 'Ownership can only be transferred to an active Super Admin.'
      });
    }

    if (successor.status === 'suspended') {
      return res.status(400).json({
        success: false,
        message: 'Cannot transfer ownership to a suspended administrator.'
      });
    }

    // Execute atomic, transaction-safe ownership transfer with session invalidation
    if (mode === 'mongodb') {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          // 1. Authoritative re-verification of current owner inside session
          const freshCurrent = await User.findById(currentOwner._id).session(session);
          if (!freshCurrent || !freshCurrent.isPrimaryOwner) {
            const err = new Error('Current user is no longer the active Primary Owner.');
            err.statusCode = 400;
            throw err;
          }

          // 2. Authoritative re-verification of successor inside session
          const freshSuccessor = await User.findById(successorId).session(session);
          if (
            !freshSuccessor ||
            freshSuccessor.role !== 'admin' ||
            !isSuperAdminUser(freshSuccessor) ||
            freshSuccessor.status === 'suspended'
          ) {
            const err = new Error('Successor is not eligible for platform ownership.');
            err.statusCode = 400;
            throw err;
          }

          // 3. Atomically demote predecessor and increment tokenVersion (session invalidation)
          const predResult = await User.updateOne(
            { _id: freshCurrent._id, isPrimaryOwner: true },
            { $set: { isPrimaryOwner: false }, $inc: { tokenVersion: 1 } },
            { session }
          );
          if (predResult.modifiedCount !== 1) {
            const err = new Error('Failed to update predecessor ownership state: concurrent modification detected.');
            err.statusCode = 409;
            throw err;
          }

          // 4. Atomically promote successor and increment tokenVersion (session invalidation)
          const succResult = await User.updateOne(
            { _id: freshSuccessor._id, isPrimaryOwner: false },
            { $set: { isPrimaryOwner: true }, $inc: { tokenVersion: 1 } },
            { session }
          );
          if (succResult.modifiedCount !== 1) {
            const err = new Error('Failed to update successor ownership state: concurrent modification detected.');
            err.statusCode = 409;
            throw err;
          }

          // 5. Invariant check: query the collection inside session to guarantee exactly one Primary Owner exists
          const ownerCount = await User.countDocuments({ isPrimaryOwner: true }).session(session);
          if (ownerCount !== 1) {
            const err = new Error(`Integrity invariant violated: expected exactly 1 Primary Owner, found ${ownerCount}.`);
            err.statusCode = 409;
            throw err;
          }
        });
      } catch (txErr) {
        if (txErr.statusCode) {
          return res.status(txErr.statusCode).json({
            success: false,
            message: txErr.message
          });
        }
        throw txErr;
      } finally {
        await session.endSession();
      }
    } else {
      // In-memory demo mode fallback: synchronous atomic execution with invariant verification
      if (!currentOwner.isPrimaryOwner) {
        return res.status(400).json({
          success: false,
          message: 'Current user is no longer the active Primary Owner.'
        });
      }

      // Demote predecessor and increment tokenVersion
      currentOwner.isPrimaryOwner = false;
      currentOwner.tokenVersion = (currentOwner.tokenVersion || 0) + 1;

      // Promote successor and increment tokenVersion
      successor.isPrimaryOwner = true;
      successor.tokenVersion = (successor.tokenVersion || 0) + 1;

      // Enforce invariant in memory
      const inMemoryOwners = (inMemoryStore.users || []).filter((u) => u.isPrimaryOwner);
      if (inMemoryOwners.length !== 1) {
        // Rollback in-memory state
        currentOwner.isPrimaryOwner = true;
        successor.isPrimaryOwner = false;
        return res.status(409).json({
          success: false,
          message: `Integrity invariant violated: expected exactly 1 Primary Owner, found ${inMemoryOwners.length}.`
        });
      }
    }

    await logAdminAction({
      req,
      action: 'PRIMARY_OWNERSHIP_TRANSFERRED',
      targetType: 'User',
      targetId: String(successor._id || successor.id),
      outcome: 'success',
      reason: 'Platform Primary Ownership transferred successfully.',
      details: {
        predecessorEmail: currentOwner.email,
        successorEmail: successor.email
      }
    });

    return res.status(200).json({
      success: true,
      message: `Platform ownership successfully transferred to ${successor.email}.`
    });
  } catch (err) {
    next(err);
  }
}
