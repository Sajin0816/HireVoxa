import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { Company } from '../models/Company.js';
import { AdminInvitation } from '../models/AdminInvitation.js';
import { inMemoryStore, defaultUsers } from '../services/inMemoryStore.js';
import { getDbMode, getDbName, isDemoModeAllowed } from '../config/db.js';
import { Candidate } from '../models/Candidate.js';
import { isValidEmail } from '../utils/securityUtils.js';
import { sendWelcomeEmail, sendPasswordResetEmail } from '../services/emailService.js';
import { resolveFrontendBaseUrl, isEmailConfigured } from '../config/email.js';
import { ADMIN_ROLES, normalizeAdminRole } from '../config/permissions.js';

export const normalizeEmail = (val) => (typeof val === 'string' ? val.trim().toLowerCase() : '');

import { getJwtSecret } from '../config/jwt.js';

export { getJwtSecret };
const JWT_EXPIRES = process.env.JWT_EXPIRES_IN || '7d';
const ADMIN_JWT_EXPIRES = process.env.ADMIN_JWT_EXPIRES_IN || '4h';

export const setAuthCookie = (res, token, isAdmin = false) => {
  const isProd = process.env.NODE_ENV === 'production';
  const maxAge = isAdmin ? 4 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  res.cookie('hirevoxa_token', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge,
    path: '/'
  });
};

export const clearAuthCookie = (res) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie('hirevoxa_token', {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/'
  });
};

const generateToken = (user) => {
  const secret = getJwtSecret();
  if (!secret) {
    throw new Error('JWT_SECRET is not configured.');
  }
  const isAdmin = user.role === 'admin';
  const effectiveExpiresIn = isAdmin ? ADMIN_JWT_EXPIRES : JWT_EXPIRES;
  const effectiveCompanyId = user.companyId || (user.role === 'company' ? String(user._id) : '');
  return jwt.sign(
    {
      id: String(user._id),
      email: user.email,
      role: user.role,
      adminRole: user.adminRole || (user.role === 'admin' ? 'owner' : undefined),
      isPrimaryOwner: Boolean(user.isPrimaryOwner),
      status: user.status || 'active',
      name: user.name,
      companyName: user.companyName,
      companyId: effectiveCompanyId,
      tokenVersion: user.tokenVersion || 0
    },
    secret,
    { expiresIn: effectiveExpiresIn }
  );
};

export const register = async (req, res, next) => {
  try {
    const { name, email, password, role, companyName } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, error: 'Name, email, and password are required.' });
    }

    if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ success: false, error: 'Name, email, and password must be valid text strings.' });
    }

    const normalizedEmail = normalizeEmail(email);
    const trimmedName = name.trim();

    if (!normalizedEmail || !isValidEmail(normalizedEmail)) {
      return res.status(400).json({ success: false, error: 'Please provide a valid email address.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
    }

    const assignedRole = role || 'company';
    if (!['company', 'candidate'].includes(assignedRole)) {
      return res.status(400).json({ success: false, error: 'A new account must be either a company or candidate account.' });
    }

    const isMongo = getDbMode() === 'mongodb';

    if (isMongo) {
      const existing = await User.findOne({ email: normalizedEmail });
      if (existing) {
        return res.status(400).json({ success: false, error: 'An account with this email already exists.' });
      }

      const assignedCompanyName = companyName ? companyName.trim() : (assignedRole === 'company' ? 'My Tech Startup' : '');

      const user = new User({
        name: trimmedName,
        email: normalizedEmail,
        password,
        role: assignedRole,
        companyName: assignedCompanyName,
        companyId: ''
      });

      if (assignedRole === 'company') {
        user.companyId = String(user._id);
      }

      await user.save();

      // For company users, ensure Company record exists
      if (assignedRole === 'company') {
        await Company.create({
          name: assignedCompanyName,
          ownerId: String(user._id),
          authorizedMembers: [String(user._id)]
        }).catch(() => null);
      } else {
        await Candidate.create({
          userId: String(user._id),
          name: trimmedName,
          title: '',
          yearsOfExperience: null,
          skills: [],
          profileVisibility: 'Private'
        });
      }

      const token = generateToken(user);
      setAuthCookie(res, token);
      const userObj = user.toObject();
      delete userObj.password;

      // Dispatch welcome notification email safely
      sendWelcomeEmail(user).catch(err => console.error('[Welcome Email Error]', err.message));

      return res.status(201).json({
        success: true,
        token,
        user: userObj
      });
    } else {
      if (!isDemoModeAllowed()) {
        return res.status(503).json({
          success: false,
          error: 'Database connection unavailable. In-memory demo store is disabled in this environment.'
        });
      }
      const existing = await inMemoryStore.findUserByEmail(normalizedEmail);
      if (existing) {
        return res.status(400).json({ success: false, error: 'An account with this email already exists.' });
      }

      const assignedCompanyName = companyName ? companyName.trim() : (assignedRole === 'company' ? 'My Tech Startup' : '');

      const user = await inMemoryStore.createUser({
        name: trimmedName,
        email: normalizedEmail,
        password,
        role: assignedRole,
        companyName: assignedCompanyName
      });

      if (assignedRole === 'candidate') {
        await inMemoryStore.createCandidate({
          userId: String(user._id),
          name: trimmedName,
          title: '',
          yearsOfExperience: null,
          skills: []
        });
      }

      const token = generateToken(user);
      setAuthCookie(res, token);
      const { password: _, ...userSafe } = user;

      // Dispatch welcome notification email safely
      sendWelcomeEmail(user).catch(err => console.error('[Welcome Email Error]', err.message));

      return res.status(201).json({
        success: true,
        token,
        user: userSafe
      });
    }
  } catch (err) {
    next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Please provide both email and password.' });
    }

    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ success: false, error: 'Email and password must be valid text strings.' });
    }

    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || !isValidEmail(normalizedEmail)) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const isMongo = getDbMode() === 'mongodb';
    let user = null;

    if (isMongo) {
      user = await User.findOne({ email: normalizedEmail });
      if (!user) {
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }

      // Serverless-safe persistent lockout protection for admin accounts (P4)
      // Uniform 401 response prevents account enumeration: unknown email, bad password, and locked accounts return identical output.
      if (user.role === 'admin' && user.lockoutUntil && user.lockoutUntil > new Date()) {
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }

      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        if (user.role === 'admin') {
          user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
          // Progressive lockout: 5 attempts = 5 min, 10 attempts = 15 min, 15+ attempts = 60 min
          if (user.failedLoginAttempts >= 15) {
            user.lockoutUntil = new Date(Date.now() + 60 * 60 * 1000); // 60-minute lockout
          } else if (user.failedLoginAttempts >= 10) {
            user.lockoutUntil = new Date(Date.now() + 15 * 60 * 1000); // 15-minute lockout
          } else if (user.failedLoginAttempts >= 5) {
            user.lockoutUntil = new Date(Date.now() + 5 * 60 * 1000); // 5-minute initial lockout
          }
          await user.save();
        }
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }

      // Reset lockout counter on successful authentication
      if (user.role === 'admin' && (user.failedLoginAttempts > 0 || user.lockoutUntil)) {
        user.failedLoginAttempts = 0;
        user.lockoutUntil = null;
        await user.save();
      }

      if (user.status === 'suspended') {
        const errorMsg = `Account suspended: ${user.suspendedReason || 'Please contact platform operations.'}`;
        return res.status(403).json({
          success: false,
          error: errorMsg,
          message: errorMsg
        });
      }
      if (user.role === 'company' && !user.companyId) {
        user.companyId = String(user._id);
        await user.save();
      }
      const token = generateToken(user);
      setAuthCookie(res, token, user.role === 'admin');
      const userObj = user.toObject();
      delete userObj.password;
      return res.json({ success: true, token, user: userObj });
    } else {
      if (!isDemoModeAllowed()) {
        return res.status(503).json({
          success: false,
          error: 'Database connection unavailable. In-memory demo store is disabled in this environment.'
        });
      }
      user = await inMemoryStore.findUserByEmail(normalizedEmail);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }
      // Progressive lockout check for in-memory admin accounts
      if (user.role === 'admin' && user.lockoutUntil && user.lockoutUntil > new Date()) {
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }
      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        if (user.role === 'admin') {
          user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
          if (user.failedLoginAttempts >= 15) {
            user.lockoutUntil = new Date(Date.now() + 60 * 60 * 1000);
          } else if (user.failedLoginAttempts >= 10) {
            user.lockoutUntil = new Date(Date.now() + 15 * 60 * 1000);
          } else if (user.failedLoginAttempts >= 5) {
            user.lockoutUntil = new Date(Date.now() + 5 * 60 * 1000);
          }
        }
        return res.status(401).json({ success: false, error: 'Invalid email or password.' });
      }
      if (user.role === 'admin' && (user.failedLoginAttempts > 0 || user.lockoutUntil)) {
        user.failedLoginAttempts = 0;
        user.lockoutUntil = null;
      }
      if (user.status === 'suspended') {
        const errorMsg = `Account suspended: ${user.suspendedReason || 'Please contact platform operations.'}`;
        return res.status(403).json({
          success: false,
          error: errorMsg,
          message: errorMsg
        });
      }
      const token = generateToken(user);
      setAuthCookie(res, token);
      const { password: _, ...userSafe } = user;
      return res.json({ success: true, token, user: userSafe });
    }
  } catch (err) {
    next(err);
  }
};

export const getMe = async (req, res, next) => {
  try {
    const isMongo = getDbMode() === 'mongodb';
    if (isMongo) {
      const user = await User.findById(req.user.id).select('-password');
      if (!user) return res.status(404).json({ success: false, error: 'User not found.' });
      const userObj = user.toObject();
      if (userObj.role === 'admin') {
        const { isPrimaryOwnerUser } = await import('../config/permissions.js');
        const isOwner = await isPrimaryOwnerUser(user);
        userObj.isPrimaryOwner = Boolean(user.isPrimaryOwner || isOwner);
      }
      return res.json({ success: true, user: userObj });
    } else {
      if (!isDemoModeAllowed()) {
        return res.status(503).json({
          success: false,
          error: 'Database connection unavailable. In-memory demo store is disabled in this environment.'
        });
      }
      const user = await inMemoryStore.findUserById(req.user.id);
      if (!user) return res.status(404).json({ success: false, error: 'User not found.' });
      const { password: _, ...userSafe } = user;
      if (userSafe.role === 'admin') {
        const { isPrimaryOwnerUser } = await import('../config/permissions.js');
        const isOwner = await isPrimaryOwnerUser(user);
        userSafe.isPrimaryOwner = Boolean(user.isPrimaryOwner || isOwner);
      }
      return res.json({ success: true, user: userSafe });
    }
  } catch (err) {
    next(err);
  }
};

export const logout = async (req, res) => {
  clearAuthCookie(res);
  return res.json({
    success: true,
    message: 'Logged out successfully'
  });
};

export const demoLogin = async (req, res, next) => {
  try {
    if (!isDemoModeAllowed() || getDbMode() === 'mongodb') {
      return res.status(403).json({
        success: false,
        error: 'Demo authentication is disabled in production environments.'
      });
    }

    const { role = 'company' } = req.body;
    const targetUser = defaultUsers.find(u => u.role === role) || defaultUsers[0];
    const token = generateToken(targetUser);
    setAuthCookie(res, token);
    const { password: _, ...userSafe } = targetUser;
    return res.json({
      success: true,
      token,
      user: userSafe
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Public Acceptance of Cryptographic Administrator Invitation
 * Requirements:
 * - Atomic conditional transition (pending -> accepted) prevents race conditions
 * - Generic error for invalid, expired, used or revoked tokens
 * - Rejects if email is already an employer or candidate account
 * - Sets password and activates administrator account
 */
/**
 * Validates an admin invitation token without consuming it.
 * Returns safe invitation metadata (email, role, expiresAt) if valid.
 */
export const validateInvitation = async (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  try {
    const rawToken = req.body?.token || req.query?.token;
    if (!rawToken || typeof rawToken !== 'string' || !rawToken.trim()) {
      return res.status(400).json({
        success: false,
        valid: false,
        message: 'Invalid or expired invitation link.'
      });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
    const mode = getDbMode();
    let invitation = null;

    if (mode === 'in-memory-demo') {
      invitation = await inMemoryStore.findAdminInvitationByHash(tokenHash);
    } else {
      invitation = await AdminInvitation.findOne({ tokenHash }).select('-tokenHash').lean();
    }

    if (!invitation) {
      return res.status(400).json({
        success: false,
        valid: false,
        message: 'Invalid or expired invitation link.'
      });
    }

    if (invitation.status === 'accepted') {
      return res.status(400).json({
        success: false,
        valid: false,
        status: 'accepted',
        message: 'This invitation has already been used.'
      });
    }

    if (invitation.status === 'revoked') {
      return res.status(400).json({
        success: false,
        valid: false,
        status: 'revoked',
        message: 'This invitation has been revoked.'
      });
    }

    const now = new Date();
    if (invitation.status === 'expired' || new Date(invitation.expiresAt) <= now) {
      if (mode === 'mongodb' && invitation.status === 'pending') {
        await AdminInvitation.updateOne({ _id: invitation._id, status: 'pending' }, { $set: { status: 'expired' } });
      }
      return res.status(400).json({
        success: false,
        valid: false,
        status: 'expired',
        message: 'This invitation has expired.'
      });
    }

    if (invitation.status !== 'pending' && invitation.status !== 'delivered') {
      return res.status(400).json({
        success: false,
        valid: false,
        message: 'Invalid or expired invitation link.'
      });
    }

    return res.status(200).json({
      success: true,
      valid: true,
      invitation: {
        email: invitation.email,
        role: invitation.role,
        expiresAt: invitation.expiresAt
      }
    });
  } catch (err) {
    next(err);
  }
};

export const acceptInvitation = async (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  try {
    const { token, name, password, confirmPassword } = req.body;

    if (!token || !password) {
      return res.status(400).json({
        success: false,
        error: 'Invalid or expired invitation token.'
      });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        error: 'Passwords do not match.'
      });
    }

    if (typeof password !== 'string' || password.length < 10 || !/\d/.test(password) || !/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
      return res.status(400).json({
        success: false,
        error: 'Password must be at least 10 characters long and contain at least one digit and one special character.'
      });
    }

    // Cryptographic hash comparison
    const tokenHash = crypto.createHash('sha256').update(String(token).trim()).digest('hex');

    // Atomic conditional update (Amendment 6): pending -> accepted
    const now = new Date();
    const mode = getDbMode();
    let invitation = null;

    if (mode === 'in-memory-demo') {
      const match = await inMemoryStore.findAdminInvitationByHash(tokenHash);
      if (match && (match.status === 'pending' || match.status === 'delivered') && new Date(match.expiresAt) > now) {
        match.status = 'accepted';
        match.acceptedAt = now;
        invitation = match;
      }
    } else {
      invitation = await AdminInvitation.findOneAndUpdate(
        {
          tokenHash,
          status: { $in: ['pending', 'delivered'] },
          expiresAt: { $gt: now }
        },
        {
          $set: {
            status: 'accepted',
            acceptedAt: now
          }
        },
        { new: false }
      );
    }

    if (!invitation) {
      if (mode === 'mongodb') {
        const failedInvite = await AdminInvitation.findOneAndUpdate(
          { tokenHash, status: 'pending' },
          { $inc: { attemptCount: 1 } },
          { new: true }
        );
        if (failedInvite && failedInvite.attemptCount >= failedInvite.maxAttempts) {
          failedInvite.status = 'revoked';
          failedInvite.revokedAt = new Date();
          failedInvite.revokedReason = 'Exceeded maximum failed acceptance attempts';
          await failedInvite.save();
        }
      }
      // Single generic error for invalid, expired, used or revoked tokens
      return res.status(400).json({
        success: false,
        error: 'Invalid or expired invitation token.'
      });
    }

    // Reject if email is associated with an existing candidate or employer account (Amendment 6)
    let existingUser = null;
    if (mode === 'in-memory-demo') {
      existingUser = inMemoryStore.users?.find(
        (u) => (u.email || '').trim().toLowerCase() === String(invitation.email).trim().toLowerCase()
      );
    } else {
      existingUser = await User.findOne({ email: invitation.email });
    }

    if (existingUser && existingUser.role !== 'admin') {
      // Revert invitation status back to pending
      if (mode === 'in-memory-demo') {
        invitation.status = 'pending';
        invitation.acceptedAt = null;
      } else {
        await AdminInvitation.findByIdAndUpdate(invitation._id, {
          $set: { status: 'pending', acceptedAt: null }
        });
      }
      return res.status(400).json({
        success: false,
        error: 'This email is already associated with an existing client or candidate account.'
      });
    }

    // Reject if invitation does not contain an explicit canonical admin role
    const canonicalRoles = Object.values(ADMIN_ROLES);
    const resolvedRole = normalizeAdminRole(invitation.role);
    if (!invitation.role || !canonicalRoles.includes(resolvedRole)) {
      return res.status(400).json({
        success: false,
        error: 'Invitation contains an invalid or unknown administrator role.'
      });
    }

    let adminUser = existingUser;
    if (mode === 'in-memory-demo') {
      if (!adminUser) {
        adminUser = await inMemoryStore.createUser({
          name: (name || 'Platform Administrator').trim(),
          email: invitation.email,
          password,
          role: 'admin',
          companyName: 'Hirevoxa Ops'
        });
        adminUser.adminRole = invitation.role;
        adminUser.isPrimaryOwner = false;
      } else {
        if (name) adminUser.name = name.trim();
        adminUser.password = await bcrypt.hash(password, 10);
        adminUser.role = 'admin';
        adminUser.adminRole = invitation.role;
        adminUser.isPrimaryOwner = false;
        adminUser.status = 'active';
      }
    } else {
      if (!adminUser) {
        adminUser = new User({
          name: (name || 'Platform Administrator').trim(),
          email: invitation.email,
          password, // Hashed by pre('save') hook
          role: 'admin',
          adminRole: invitation.role,
          isPrimaryOwner: false,
          status: 'active',
          companyName: 'Hirevoxa Ops',
          companyId: ''
        });
        await adminUser.save();
      } else {
        if (name) adminUser.name = name.trim();
        adminUser.password = password; // Hashed by pre('save') hook
        adminUser.role = 'admin';
        adminUser.adminRole = invitation.role;
        adminUser.isPrimaryOwner = false;
        adminUser.status = 'active';
        await adminUser.save();
      }
    }

    if (invitation.role === ADMIN_ROLES.SUPER_ADMIN) {
      const { logAdminAction } = await import('../middleware/adminAuthMiddleware.js');
      await logAdminAction({
        req,
        action: 'SUPER_ADMIN_INVITATION_ACCEPTED',
        targetType: 'User',
        targetId: String(adminUser._id || adminUser.id),
        outcome: 'success',
        reason: 'Additional Super Admin activated their account via single-use invitation token.',
        details: { email: adminUser.email, role: adminUser.adminRole }
      });
    }

    const authToken = generateToken(adminUser);
    setAuthCookie(res, authToken, true);

    const safeUser = adminUser.toObject ? adminUser.toObject() : { ...adminUser };
    delete safeUser.password;

    return res.status(200).json({
      success: true,
      message: 'Administrative account activated successfully.',
      token: authToken,
      user: safeUser
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Initiates secure password reset workflow.
 * Always returns a generic confirmation message to prevent account enumeration.
 */
export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    const normalized = normalizeEmail(email);
    const mode = getDbMode();

    let user = null;
    if (mode === 'in-memory-demo') {
      user = inMemoryStore.users?.find(u => normalizeEmail(u.email) === normalized);
    } else {
      user = await User.findOne({ email: normalized });
    }

    // Always return generic success message to prevent user enumeration attacks
    const genericResponse = {
      success: true,
      message: 'If an account with that email exists, password reset instructions have been sent.'
    };

    if (!user || user.status === 'suspended') {
      return res.status(200).json(genericResponse);
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    if (mode === 'in-memory-demo') {
      user.resetPasswordToken = tokenHash;
      user.resetPasswordExpires = expiresAt;
    } else {
      user.resetPasswordToken = tokenHash;
      user.resetPasswordExpires = expiresAt;
      await user.save();
    }

    const frontendBase = resolveFrontendBaseUrl();
    const resetUrl = `${frontendBase}/reset-password#token=${rawToken}`;

    // QA local outbox write
    const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.VERCEL_URL || process.env.VERCEL_BRANCH_URL);
    if (!isVercel && process.env.NODE_ENV !== 'production' && process.env.QA_LOCAL_OUTBOX === 'true') {
      const activeDb = getDbName();
      if (activeDb !== 'hirevoxa') {
        try {
          const fs = await import('fs');
          const path = await import('path');
          const outboxDir = path.resolve(process.cwd(), 'scratch');
          if (!fs.existsSync(outboxDir)) fs.mkdirSync(outboxDir, { recursive: true });
          const outboxPath = path.join(outboxDir, 'qa_email_outbox.json');
          const existingOutbox = fs.existsSync(outboxPath) ? JSON.parse(fs.readFileSync(outboxPath, 'utf8')) : [];
          existingOutbox.push({
            type: 'PASSWORD_RESET',
            to: normalized,
            resetUrl,
            rawToken,
            createdAt: new Date().toISOString()
          });
          fs.writeFileSync(outboxPath, JSON.stringify(existingOutbox, null, 2));
        } catch (e) {
          console.warn('[QA Outbox Error]', e.message);
        }
      }
    }

    if (isEmailConfigured()) {
      sendPasswordResetEmail({
        email: normalized,
        name: user.name,
        resetUrl,
        expiresHours: 1
      }).catch(err => console.error('[Password Reset Email Error]', err.message));
    }

    return res.status(200).json(genericResponse);
  } catch (err) {
    next(err);
  }
};

/**
 * Consumes one-time password reset token and sets new password.
 */
export const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ success: false, message: 'Password reset token is required.' });
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const mode = getDbMode();

    let user = null;
    if (mode === 'in-memory-demo') {
      user = inMemoryStore.users?.find(
        u => u.resetPasswordToken === tokenHash && u.resetPasswordExpires && new Date(u.resetPasswordExpires) > new Date()
      );
      if (!user) {
        return res.status(400).json({ success: false, message: 'Invalid or expired password reset token.' });
      }
      user.password = await bcrypt.hash(password, 10);
      user.resetPasswordToken = null;
      user.resetPasswordExpires = null;
      user.tokenVersion = (user.tokenVersion || 0) + 1;
    } else {
      user = await User.findOne({
        resetPasswordToken: tokenHash,
        resetPasswordExpires: { $gt: new Date() }
      });

      if (!user) {
        return res.status(400).json({ success: false, message: 'Invalid or expired password reset token.' });
      }

      user.password = password; // Hashed by pre-save hook
      user.resetPasswordToken = null;
      user.resetPasswordExpires = null;
      user.tokenVersion = (user.tokenVersion || 0) + 1; // Invalidate all prior sessions!
      await user.save();
    }

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully. You may now sign in with your new password.'
    });
  } catch (err) {
    next(err);
  }
};


