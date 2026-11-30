#!/usr/bin/env node
/**
 * Hardened Super Admin Bootstrap & Emergency Recovery CLI for GitNexus (formerly Hirevoxa)
 *
 * Security Requirements & Invariants:
 * 1. Passwords must NEVER be passed as CLI arguments (prevents shell history and process table exposure).
 * 2. Passwords read exclusively from process.env.BOOTSTRAP_ADMIN_PASSWORD or secure masked interactive prompt.
 * 3. Enforces Single Active Super Admin invariant: platform must have strictly ONE active Super Admin.
 * 4. Normal bootstrap is locked if an active Super Admin exists.
 * 5. Emergency recovery of existing Super Admin requires explicit --force-recovery, database/env confirmation,
 *    and confirmation phrase: CONFIRM_RECOVERY_OVERWRITE_OWNER.
 * 6. Replacement of Super Admin with a DIFFERENT email requires explicit --replace-super-admin, dual identity confirmation
 *    (both current and replacement admin emails), database and environment confirmations, and confirmation phrase.
 * 7. Production recovery safeguards: an environment variable alone is NOT sufficient. Requires:
 *    - ALLOW_PRODUCTION_BOOTSTRAP=true
 *    - CLI flag: --production-emergency-override
 *    - Confirmation phrase: CONFIRM_EMERGENCY_PRODUCTION_OVERRIDE_HIREVOXA
 *    - Explicit target database ('hirevoxa') and environment ('production') confirmations.
 * 8. Safe rollback procedure (--rollback --restore-admin <email>) restores previous owner, demotes replacement,
 *    and maintains the single active Super Admin invariant.
 * 9. All operations (successful and failed attempts) write immutable audit logs with zero credential/hash exposure.
 * 10. CLI-only: strictly inaccessible via any HTTP API endpoint or controller.
 */

import readline from 'readline';
import { Writable } from 'stream';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDB, disconnectDB, getDbMode, getDbName, resolveDbName } from '../config/db.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { inMemoryStore } from '../services/inMemoryStore.js';
import { isDemoModeAllowed } from '../config/db.js';
import {
  ADMIN_ROLES,
  normalizeAdminRole,
  SUPER_ADMIN_MONGO_CRITERIA,
  isSuperAdminUser
} from '../config/permissions.js';

export const RECOVERY_CONFIRMATION_PHRASE = 'CONFIRM_RECOVERY_OVERWRITE_OWNER';
export const PRODUCTION_OVERRIDE_PHRASE = 'CONFIRM_EMERGENCY_PRODUCTION_OVERRIDE_HIREVOXA';
export const ROLLBACK_CONFIRMATION_PHRASE = 'CONFIRM_ROLLBACK_RESTORE_SUPER_ADMIN';

export function parseArgs(rawArgs = null) {
  const args = rawArgs || process.argv.slice(2);
  const parsed = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].substring(2);
      const nextArg = args[i + 1];
      if (nextArg && !nextArg.startsWith('--')) {
        parsed[key] = nextArg;
        i++;
      } else {
        parsed[key] = true;
      }
    }
  }
  return parsed;
}

export function validatePassword(password) {
  if (!password || typeof password !== 'string') return false;
  if (password.length < 10) return false;
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);
  return hasDigit && hasSpecial;
}

function promptHidden(query) {
  return new Promise((resolve) => {
    let muted = false;
    const mutableStdout = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) {
          process.stdout.write(chunk, encoding);
        }
        callback();
      }
    });

    const isTTY = Boolean(process.stdin.isTTY);
    const rl = readline.createInterface({
      input: process.stdin,
      output: isTTY ? mutableStdout : process.stdout,
      terminal: isTTY
    });

    process.stdout.write(query);
    if (isTTY) {
      muted = true;
    }

    rl.question('', (answer) => {
      if (isTTY) {
        muted = false;
        process.stdout.write('\n');
      }
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptQuestion(query) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function resolveConfirmation({
  argKey,
  envKey,
  promptText,
  args,
  isInteractive = true,
  hidden = false
}) {
  if (args && args[argKey] !== undefined && args[argKey] !== null) {
    return String(args[argKey]).trim();
  }
  if (process.env[envKey] !== undefined && process.env[envKey] !== null) {
    return String(process.env[envKey]).trim();
  }
  if (isInteractive && process.stdin.isTTY) {
    if (hidden) {
      return (await promptHidden(promptText)).trim();
    } else {
      return (await promptQuestion(promptText)).trim();
    }
  }
  return '';
}

/**
 * Sanitizes details and records append-only audit log entry with zero credential exposure.
 */
export async function safeLogAudit(mode, logData) {
  try {
    const sanitizeObj = (obj) => {
      if (!obj || typeof obj !== 'object') return obj;
      const clean = Array.isArray(obj) ? [] : {};
      for (const [k, v] of Object.entries(obj)) {
        if (/password|hash|token|secret|credential|auth/i.test(k)) {
          clean[k] = '[REDACTED]';
        } else if (typeof v === 'object' && v !== null) {
          clean[k] = sanitizeObj(v);
        } else if (typeof v === 'string' && /password|token|secret/i.test(v) && v.length > 20) {
          clean[k] = '[REDACTED]';
        } else {
          clean[k] = v;
        }
      }
      return clean;
    };

    const sanitizedDetails = sanitizeObj(logData.details || {});
    const sanitizedReason = (logData.reason || '').replace(/password[^\s,.]+/gi, '[REDACTED]');

    const payload = {
      actorId: logData.actorId || 'CLI_BOOTSTRAP',
      actorEmail: logData.actorEmail || 'system@gitnexus.internal',
      actorRole: logData.actorRole || ADMIN_ROLES.SUPER_ADMIN,
      action: logData.action,
      targetType: logData.targetType || 'User',
      targetId: logData.targetId ? String(logData.targetId) : '',
      outcome: logData.outcome || 'success',
      reason: sanitizedReason,
      details: sanitizedDetails,
      timestamp: new Date()
    };

    if (mode === 'mongodb') {
      await AuditLog.create(payload);
    } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
      if (typeof inMemoryStore.createAuditLog === 'function') {
        inMemoryStore.createAuditLog(payload);
      } else {
        if (!Array.isArray(inMemoryStore.auditLogs)) {
          inMemoryStore.auditLogs = [];
        }
        inMemoryStore.auditLogs.unshift(payload);
      }
    }
  } catch (err) {
    console.warn(`[Bootstrap Audit Warning] Failed to write audit log: ${err.message}`);
  }
}

async function findActiveSuperAdmin(mode) {
  if (mode === 'mongodb') {
    return await User.findOne({
      ...SUPER_ADMIN_MONGO_CRITERIA,
      status: 'active'
    });
  } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
    return (inMemoryStore.users || []).find(
      (u) => isSuperAdminUser(u) && (u.status || 'active') === 'active'
    );
  }
  return null;
}

async function findUserByEmail(mode, email) {
  const normEmail = (email || '').toLowerCase().trim();
  if (mode === 'mongodb') {
    return await User.findOne({ email: normEmail });
  } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
    return (inMemoryStore.users || []).find(
      (u) => (u.email || '').toLowerCase().trim() === normEmail
    );
  }
  return null;
}

async function saveOrUpdateUser(mode, userDoc, updates) {
  if (mode === 'mongodb') {
    Object.assign(userDoc, updates);
    return await userDoc.save();
  } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
    Object.assign(userDoc, updates);
    if (updates.password) {
      userDoc.password = bcrypt.hashSync(updates.password, 10);
    }
    return userDoc;
  }
}

async function createNewSuperAdmin(mode, userData) {
  if (mode === 'mongodb') {
    return await User.create({
      name: userData.name,
      email: userData.email,
      password: userData.password,
      role: 'admin',
      adminRole: ADMIN_ROLES.SUPER_ADMIN,
      isPrimaryOwner: true,
      status: 'active',
      companyName: 'GitNexus Ops',
      companyId: ''
    });
  } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
    const newUser = {
      _id: `usr-admin-${Date.now()}`,
      name: userData.name,
      email: userData.email,
      password: bcrypt.hashSync(userData.password, 10),
      role: 'admin',
      adminRole: ADMIN_ROLES.SUPER_ADMIN,
      isPrimaryOwner: true,
      status: 'active',
      companyName: 'GitNexus Ops',
      companyId: '',
      createdAt: new Date()
    };
    inMemoryStore.users.push(newUser);
    return newUser;
  }
}

export async function runBootstrap(customArgs = null) {
  console.log('=== GITNEXUS SECURE PLATFORM SUPER ADMIN BOOTSTRAP ===');
  const args = customArgs || parseArgs();

  // 1. Password must NEVER be passed as a command-line argument
  if (args.password || process.argv.some((a) => a.startsWith('--password'))) {
    console.error('FATAL SECURITY ERROR: Providing passwords via command-line arguments is strictly prohibited.');
    console.error('Pass password via BOOTSTRAP_ADMIN_PASSWORD environment variable or enter at the secure prompt.');
    if (!customArgs) process.exit(1);
    throw new Error('Command-line password prohibited');
  }

  const isRollback = Boolean(args.rollback);
  const isForceRecovery = Boolean(args['force-recovery']);
  const isReplaceSuperAdmin = Boolean(args['replace-super-admin']);

  // Resolve target email and name
  let email = (args.email || '').trim().toLowerCase();
  let name = (args.name || 'Platform Super Admin').trim();
  const restoreEmail = (args['restore-admin'] || process.env.RESTORE_ADMIN_EMAIL || '').trim().toLowerCase();

  if (isRollback) {
    if (!restoreEmail || !restoreEmail.includes('@')) {
      console.error('ERROR: A valid --restore-admin <email> argument is required for rollback.');
      if (!customArgs) process.exit(1);
      throw new Error('Rollback error: --restore-admin <email> is required');
    }
  } else {
    if (!email || !email.includes('@')) {
      console.error('ERROR: A valid --email argument is required.');
      if (!customArgs) process.exit(1);
      throw new Error('Valid email required');
    }
  }

  // Obtain password securely (optional for rollback if keeping previous credentials, mandatory for bootstrap/recovery)
  let password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!password && !isRollback) {
    password = await promptHidden('Enter Super Admin Password (min 10 chars, 1 digit, 1 special char): ');
  }

  if (password && !validatePassword(password)) {
    console.error('ERROR: Password must be at least 10 characters long and contain at least one digit and one special character.');
    if (!customArgs) process.exit(1);
    throw new Error('Invalid password complexity');
  }

  if (!isRollback && !password) {
    console.error('ERROR: Password is required for bootstrap or recovery.');
    if (!customArgs) process.exit(1);
    throw new Error('Invalid password complexity');
  }

  await connectDB();
  const mode = getDbMode();
  let targetDb = getDbName();
  if (targetDb === 'none' || !targetDb) {
    targetDb = resolveDbName();
  }
  if (process.env.TARGET_DB_NAME) {
    targetDb = process.env.TARGET_DB_NAME;
  }
  const activeEnv = process.env.NODE_ENV || 'development';
  console.log(`[Bootstrap] Connected to database: ${targetDb} (Mode: ${mode}, Env: ${activeEnv})`);

  // =========================================================================
  // PRODUCTION RECOVERY SAFEGUARDS (Requirement 5)
  // An environment variable alone is NOT sufficient protection.
  // =========================================================================
  const isProductionTarget = targetDb === 'hirevoxa' || activeEnv === 'production';
  if (isProductionTarget) {
    if (process.env.ALLOW_PRODUCTION_BOOTSTRAP !== 'true') {
      await safeLogAudit(mode, {
        action: isRollback ? 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT' : isForceRecovery ? 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT' : 'ADMIN_BOOTSTRAP_ATTEMPT',
        outcome: 'failure',
        reason: 'Production execution blocked: Missing mandatory environment variable ALLOW_PRODUCTION_BOOTSTRAP=true.',
        details: { targetDb, attemptedEmail: email || restoreEmail }
      });
      await disconnectDB().catch(() => { });
      console.error("FATAL ERROR: Bootstrap execution against production database 'hirevoxa' is blocked by default safety policy.");
      console.error("To authorize execution on production, set ALLOW_PRODUCTION_BOOTSTRAP=true in your environment.");
      if (!customArgs) process.exit(1);
      throw new Error('Production bootstrap prohibited without explicit authorization: Missing mandatory environment variable ALLOW_PRODUCTION_BOOTSTRAP=true');
    }

    if (!args['production-emergency-override']) {
      await safeLogAudit(mode, {
        action: isRollback ? 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT' : isForceRecovery ? 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT' : 'ADMIN_BOOTSTRAP_ATTEMPT',
        outcome: 'failure',
        reason: 'Production execution blocked: An environment variable alone is not sufficient protection. Missing mandatory CLI flag --production-emergency-override.',
        details: { targetDb, attemptedEmail: email || restoreEmail }
      });
      await disconnectDB().catch(() => { });
      console.error('FATAL ERROR: An environment variable alone is not sufficient protection for production operations.');
      console.error('Explicit CLI flag --production-emergency-override is required to proceed.');
      if (!customArgs) process.exit(1);
      throw new Error('Production execution blocked: An environment variable alone is not sufficient protection. Missing mandatory CLI flag --production-emergency-override.');
    }

    const confirmProdPhrase = await resolveConfirmation({
      argKey: 'confirm-production-phrase',
      envKey: 'CONFIRM_PRODUCTION_PHRASE',
      promptText: `Type '${PRODUCTION_OVERRIDE_PHRASE}' to authorize production execution: `,
      args
    });

    if (confirmProdPhrase !== PRODUCTION_OVERRIDE_PHRASE) {
      await safeLogAudit(mode, {
        action: isRollback ? 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT' : isForceRecovery ? 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT' : 'ADMIN_BOOTSTRAP_ATTEMPT',
        outcome: 'failure',
        reason: 'Production emergency confirmation phrase mismatch.',
        details: { targetDb, attemptedEmail: email || restoreEmail }
      });
      await disconnectDB().catch(() => { });
      console.error('[Production Aborted] Production emergency confirmation phrase mismatch.');
      if (!customArgs) process.exit(1);
      throw new Error('Production emergency confirmation phrase mismatch. Operation halted.');
    }

    const confirmDb = await resolveConfirmation({
      argKey: 'confirm-target-db',
      envKey: 'CONFIRM_TARGET_DB',
      promptText: "Confirm target database name ['hirevoxa']: ",
      args
    });

    if (confirmDb.toLowerCase() !== 'hirevoxa') {
      await safeLogAudit(mode, {
        action: isRollback ? 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT' : isForceRecovery ? 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT' : 'ADMIN_BOOTSTRAP_ATTEMPT',
        outcome: 'failure',
        reason: "Target database confirmation must explicitly match 'hirevoxa'.",
        details: { targetDb, confirmedDb: confirmDb }
      });
      await disconnectDB().catch(() => { });
      console.error("FATAL ERROR: Target database confirmation must explicitly match 'hirevoxa'.");
      if (!customArgs) process.exit(1);
      throw new Error("Production execution blocked: Target database confirmation must explicitly match 'hirevoxa'.");
    }

    const confirmEnv = await resolveConfirmation({
      argKey: 'confirm-target-env',
      envKey: 'CONFIRM_TARGET_ENV',
      promptText: "Confirm target environment ['production']: ",
      args
    });

    if (confirmEnv.toLowerCase() !== 'production') {
      await safeLogAudit(mode, {
        action: isRollback ? 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT' : isForceRecovery ? 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT' : 'ADMIN_BOOTSTRAP_ATTEMPT',
        outcome: 'failure',
        reason: "Target environment confirmation must explicitly match 'production'.",
        details: { activeEnv, confirmedEnv: confirmEnv }
      });
      await disconnectDB().catch(() => { });
      console.error("FATAL ERROR: Target environment confirmation must explicitly match 'production'.");
      if (!customArgs) process.exit(1);
      throw new Error("Production execution blocked: Target environment confirmation must explicitly match 'production'.");
    }
  }

  try {
    const existingSuperAdmin = await findActiveSuperAdmin(mode);

    // =========================================================================
    // BRANCH 1: ROLLBACK PROCEDURE (Requirement 7)
    // =========================================================================
    if (isRollback) {
      console.warn(`[ROLLBACK MODE] Super Admin authority rollback requested to restore: ${restoreEmail}`);
      if (!existingSuperAdmin) {
        throw new Error('Rollback error: No active Super Admin found to roll back.');
      }
      if (restoreEmail === existingSuperAdmin.email.toLowerCase()) {
        throw new Error('Rollback error: Restored administrator email is already the active Super Admin.');
      }

      const targetToRestore = await findUserByEmail(mode, restoreEmail);
      if (!targetToRestore) {
        await safeLogAudit(mode, {
          action: 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT',
          outcome: 'failure',
          reason: `Target administrator (${restoreEmail}) not found in system.`,
          details: { currentSuperAdmin: existingSuperAdmin.email, restoreEmail, targetDb }
        });
        throw new Error(`Rollback error: Target administrator (${restoreEmail}) not found.`);
      }

      // Explicit confirmations for rollback
      const cAdmin = await resolveConfirmation({
        argKey: 'confirm-current-admin',
        envKey: 'CONFIRM_CURRENT_ADMIN',
        promptText: `Confirm current Super Admin email [${existingSuperAdmin.email}]: `,
        args
      });
      if (cAdmin.toLowerCase() !== existingSuperAdmin.email.toLowerCase()) {
        await safeLogAudit(mode, {
          action: 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT',
          outcome: 'failure',
          reason: `Current administrator identity confirmation mismatch (${cAdmin} vs ${existingSuperAdmin.email}).`,
          details: { targetDb, restoreEmail }
        });
        throw new Error(`Rollback confirmation mismatch: Current administrator identity does not match (${existingSuperAdmin.email}).`);
      }

      const rAdmin = await resolveConfirmation({
        argKey: 'confirm-restore-admin',
        envKey: 'CONFIRM_RESTORE_ADMIN',
        promptText: `Confirm restore Super Admin email [${restoreEmail}]: `,
        args
      });
      if (rAdmin.toLowerCase() !== restoreEmail) {
        await safeLogAudit(mode, {
          action: 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT',
          outcome: 'failure',
          reason: `Restore administrator identity confirmation mismatch (${rAdmin} vs ${restoreEmail}).`,
          details: { targetDb, currentSuperAdmin: existingSuperAdmin.email }
        });
        throw new Error(`Rollback confirmation mismatch: Restore administrator identity does not match (${restoreEmail}).`);
      }

      const tDb = await resolveConfirmation({
        argKey: 'confirm-target-db',
        envKey: 'CONFIRM_TARGET_DB',
        promptText: `Confirm target database [${targetDb}]: `,
        args
      });
      if (tDb.toLowerCase() !== targetDb.toLowerCase()) {
        await safeLogAudit(mode, {
          action: 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT',
          outcome: 'failure',
          reason: `Target database confirmation mismatch (${tDb} vs ${targetDb}).`,
          details: { restoreEmail }
        });
        throw new Error(`Rollback confirmation mismatch: Target database does not match connected database (${targetDb}).`);
      }

      const tEnv = await resolveConfirmation({
        argKey: 'confirm-target-env',
        envKey: 'CONFIRM_TARGET_ENV',
        promptText: `Confirm target environment [${activeEnv}]: `,
        args
      });
      if (tEnv.toLowerCase() !== activeEnv.toLowerCase()) {
        await safeLogAudit(mode, {
          action: 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT',
          outcome: 'failure',
          reason: `Target environment confirmation mismatch (${tEnv} vs ${activeEnv}).`,
          details: { restoreEmail }
        });
        throw new Error(`Rollback confirmation mismatch: Target environment does not match active environment (${activeEnv}).`);
      }

      const rPhrase = await resolveConfirmation({
        argKey: 'confirm-phrase',
        envKey: 'CONFIRM_RECOVERY_PHRASE',
        promptText: `Type '${ROLLBACK_CONFIRMATION_PHRASE}' to confirm rollback: `,
        args
      });
      if (rPhrase !== ROLLBACK_CONFIRMATION_PHRASE) {
        await safeLogAudit(mode, {
          action: 'ADMIN_RECOVERY_ROLLBACK_ATTEMPT',
          outcome: 'failure',
          reason: 'Rollback confirmation phrase mismatch.',
          details: { restoreEmail, currentSuperAdmin: existingSuperAdmin.email, targetDb }
        });
        throw new Error('Rollback confirmation phrase mismatch. Operation halted.');
      }

      let restoredUser;
      if (mode === 'mongodb') {
        const session = await mongoose.startSession();
        try {
          await session.withTransaction(async () => {
            const freshExisting = await User.findById(existingSuperAdmin._id).session(session);
            if (freshExisting) {
              freshExisting.isPrimaryOwner = false;
              freshExisting.adminRole = ADMIN_ROLES.OPERATIONS_ADMIN;
              freshExisting.status = 'suspended';
              freshExisting.suspendedReason = 'Super Admin authority rolled back to previous owner via CLI.';
              freshExisting.suspendedAt = new Date();
              freshExisting.tokenVersion = (freshExisting.tokenVersion || 0) + 1;
              await freshExisting.save({ session });
            }

            const freshTarget = await User.findById(targetToRestore._id).session(session);
            if (!freshTarget) throw new Error('Target user to restore not found in database session.');
            freshTarget.role = 'admin';
            freshTarget.adminRole = ADMIN_ROLES.SUPER_ADMIN;
            freshTarget.isPrimaryOwner = true;
            freshTarget.status = 'active';
            freshTarget.suspendedReason = '';
            freshTarget.suspendedAt = null;
            freshTarget.failedLoginAttempts = 0;
            freshTarget.lockoutUntil = null;
            freshTarget.tokenVersion = (freshTarget.tokenVersion || 0) + 1;
            if (password) {
              freshTarget.password = password;
            }
            await freshTarget.save({ session });
            restoredUser = freshTarget;

            const ownerCount = await User.countDocuments({ isPrimaryOwner: true }).session(session);
            if (ownerCount !== 1) {
              throw new Error(`Integrity invariant violated during rollback: expected 1 Primary Owner, found ${ownerCount}.`);
            }
          });
        } finally {
          await session.endSession();
        }
      } else {
        // Demote current Super Admin -> suspended, operations_admin
        await saveOrUpdateUser(mode, existingSuperAdmin, {
          status: 'suspended',
          adminRole: ADMIN_ROLES.OPERATIONS_ADMIN,
          isPrimaryOwner: false,
          suspendedReason: 'Super Admin authority rolled back to previous owner via CLI.',
          suspendedAt: new Date()
        });

        // Restore target user -> active, super_admin, primary_owner
        const restoreUpdates = {
          role: 'admin',
          adminRole: ADMIN_ROLES.SUPER_ADMIN,
          isPrimaryOwner: true,
          status: 'active',
          suspendedReason: '',
          suspendedAt: null,
          failedLoginAttempts: 0,
          lockoutUntil: null
        };
        if (password) {
          restoreUpdates.password = password;
        }
        restoredUser = await saveOrUpdateUser(mode, targetToRestore, restoreUpdates);
      }

      await safeLogAudit(mode, {
        action: 'ADMIN_RECOVERY_ROLLBACK',
        outcome: 'success',
        reason: 'Super Admin authority rolled back to previous owner.',
        targetId: String(restoredUser._id),
        details: { restoredAdmin: restoreEmail, demotedAdmin: existingSuperAdmin.email, targetDb }
      });

      await safeLogAudit(mode, {
        action: 'ADMIN_STATUS_UPDATED',
        outcome: 'success',
        reason: 'Temporary Super Admin demoted and suspended during rollback.',
        targetId: String(existingSuperAdmin._id),
        details: { demotedSuperAdmin: existingSuperAdmin.email, restoredSuperAdmin: restoreEmail, targetDb }
      });

      console.log(`[Rollback Succeeded] Restored Super Admin authority to ${restoreEmail}. Previous Super Admin ${existingSuperAdmin.email} is suspended.`);
      await disconnectDB().catch(() => { });
      return restoredUser;
    }

    // =========================================================================
    // BRANCH 2: NORMAL BOOTSTRAP WHEN SUPER ADMIN EXISTS (Requirement 2 & 6)
    // =========================================================================
    if (existingSuperAdmin && !isForceRecovery) {
      await safeLogAudit(mode, {
        action: 'ADMIN_BOOTSTRAP_ATTEMPT',
        outcome: 'failure',
        reason: `Single-Super-Admin lock active: active Super Admin already exists (${existingSuperAdmin.email}).`,
        details: { attemptedEmail: email, existingSuperAdmin: existingSuperAdmin.email, targetDb }
      });
      console.error(`[Bootstrap Locked] An active Super Admin already exists (${existingSuperAdmin.email}).`);
      console.error('Additional administrators must be invited through Team Management in the Admin Panel.');
      console.error('To recover an inaccessible instance, rerun with --force-recovery and provide the recovery confirmation phrase.');
      await disconnectDB().catch(() => { });
      if (!customArgs) process.exit(1);
      throw new Error('Single-Super-Admin lock active');
    }

    // =========================================================================
    // BRANCH 3: EMERGENCY RECOVERY (Requirements 2, 3, 6, 8)
    // =========================================================================
    if (existingSuperAdmin && isForceRecovery) {
      const isDifferentEmail = email !== existingSuperAdmin.email.toLowerCase();

      // Check: Preventing accidental replacement of existing Super Admin
      if (isDifferentEmail && !isReplaceSuperAdmin) {
        await safeLogAudit(mode, {
          action: 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT',
          outcome: 'failure',
          reason: 'Super Admin replacement blocked: missing explicit --replace-super-admin flag.',
          details: { requestedEmail: email, existingSuperAdmin: existingSuperAdmin.email, targetDb }
        });
        await disconnectDB().catch(() => { });
        console.error(`[Recovery Blocked] Existing Super Admin (${existingSuperAdmin.email}) differs from requested recovery email (${email}).`);
        console.error('Replacing an active Super Admin with a different identity requires explicit flag --replace-super-admin and dual confirmation.');
        if (!customArgs) process.exit(1);
        throw new Error('Super Admin replacement blocked: requested email does not match existing Super Admin. Replacing an active Super Admin requires explicit flag --replace-super-admin and dual confirmation.');
      }

      console.warn(`[RECOVERY MODE] Emergency recovery requested for Super Admin account.`);

      // Check confirmations
      if (isDifferentEmail) {
        const cAdmin = await resolveConfirmation({
          argKey: 'confirm-current-admin',
          envKey: 'CONFIRM_CURRENT_ADMIN',
          promptText: `Confirm current Super Admin email [${existingSuperAdmin.email}]: `,
          args
        });
        if (cAdmin.toLowerCase() !== existingSuperAdmin.email.toLowerCase()) {
          await safeLogAudit(mode, {
            action: 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT',
            outcome: 'failure',
            reason: `Current administrator identity confirmation mismatch (${cAdmin} vs ${existingSuperAdmin.email}).`,
            details: { targetDb, requestedEmail: email }
          });
          await disconnectDB().catch(() => { });
          if (!customArgs) process.exit(1);
          throw new Error(`Confirmation mismatch: Current administrator identity does not match existing Super Admin (${existingSuperAdmin.email}).`);
        }

        const rAdmin = await resolveConfirmation({
          argKey: 'confirm-replacement-admin',
          envKey: 'CONFIRM_REPLACEMENT_ADMIN',
          promptText: `Confirm replacement Super Admin email [${email}]: `,
          args
        });
        if (rAdmin.toLowerCase() !== email) {
          await safeLogAudit(mode, {
            action: 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT',
            outcome: 'failure',
            reason: `Replacement administrator identity confirmation mismatch (${rAdmin} vs ${email}).`,
            details: { targetDb, existingSuperAdmin: existingSuperAdmin.email }
          });
          await disconnectDB().catch(() => { });
          if (!customArgs) process.exit(1);
          throw new Error(`Confirmation mismatch: Replacement administrator identity does not match requested email (${email}).`);
        }
      }

      // Database confirmation
      const tDb = await resolveConfirmation({
        argKey: 'confirm-target-db',
        envKey: 'CONFIRM_TARGET_DB',
        promptText: `Confirm target database [${targetDb}]: `,
        args
      });
      if (tDb.toLowerCase() !== targetDb.toLowerCase()) {
        await safeLogAudit(mode, {
          action: 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT',
          outcome: 'failure',
          reason: `Target database confirmation mismatch (${tDb} vs ${targetDb}).`,
          details: { email, existingSuperAdmin: existingSuperAdmin.email }
        });
        await disconnectDB().catch(() => { });
        if (!customArgs) process.exit(1);
        throw new Error(`Confirmation mismatch: Target database does not match connected database (${targetDb}).`);
      }

      // Environment confirmation
      const tEnv = await resolveConfirmation({
        argKey: 'confirm-target-env',
        envKey: 'CONFIRM_TARGET_ENV',
        promptText: `Confirm target environment [${activeEnv}]: `,
        args
      });
      if (tEnv.toLowerCase() !== activeEnv.toLowerCase()) {
        await safeLogAudit(mode, {
          action: 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT',
          outcome: 'failure',
          reason: `Target environment confirmation mismatch (${tEnv} vs ${activeEnv}).`,
          details: { email, targetDb }
        });
        await disconnectDB().catch(() => { });
        if (!customArgs) process.exit(1);
        throw new Error(`Confirmation mismatch: Target environment does not match active environment (${activeEnv}).`);
      }

      // Confirmation phrase
      const confirmPhrase = await resolveConfirmation({
        argKey: 'confirm-phrase',
        envKey: 'CONFIRM_RECOVERY_PHRASE',
        promptText: `Type '${RECOVERY_CONFIRMATION_PHRASE}' to confirm recovery: `,
        args
      });
      if (confirmPhrase.trim() !== RECOVERY_CONFIRMATION_PHRASE) {
        await safeLogAudit(mode, {
          action: 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT',
          outcome: 'failure',
          reason: 'Recovery confirmation phrase mismatch.',
          details: { email, existingSuperAdmin: existingSuperAdmin.email, targetDb }
        });
        await disconnectDB().catch(() => { });
        console.error('[Recovery Aborted] Confirmation phrase mismatch. Emergency recovery halted.');
        if (!customArgs) process.exit(1);
        throw new Error('Recovery confirmation phrase mismatch');
      }

      if (!isDifferentEmail) {
        // Credential Recovery for EXISTING Super Admin
        const updated = await saveOrUpdateUser(mode, existingSuperAdmin, {
          password,
          role: 'admin',
          adminRole: ADMIN_ROLES.SUPER_ADMIN,
          status: 'active',
          failedLoginAttempts: 0,
          lockoutUntil: null,
          suspendedReason: '',
          suspendedAt: null
        });

        await safeLogAudit(mode, {
          action: 'ADMIN_BOOTSTRAP_RECOVERY',
          outcome: 'success',
          reason: 'Existing Super Admin credential recovery executed.',
          targetId: String(updated._id),
          details: { email, recoveryType: 'credential_reset', targetDb }
        });

        console.log(`[Bootstrap Recovery] Successfully reset credentials for existing Super Admin: ${email}`);
        await disconnectDB().catch(() => { });
        return updated;
      } else {
        // Replacement of Super Admin with DIFFERENT email
        // Demote and suspend previous Super Admin to preserve Single-Super-Admin invariant and history
        let targetUser;

        if (mode === 'mongodb') {
          const session = await mongoose.startSession();
          try {
            await session.withTransaction(async () => {
              const freshExisting = await User.findById(existingSuperAdmin._id).session(session);
              if (!freshExisting || !freshExisting.isPrimaryOwner) {
                throw new Error('Integrity check failed: Existing Super Admin is no longer the active Primary Owner.');
              }

              freshExisting.isPrimaryOwner = false;
              freshExisting.adminRole = ADMIN_ROLES.OPERATIONS_ADMIN;
              freshExisting.status = 'suspended';
              freshExisting.suspendedReason = `Superseded by emergency recovery replacement: ${email}`;
              freshExisting.suspendedAt = new Date();
              freshExisting.tokenVersion = (freshExisting.tokenVersion || 0) + 1;
              await freshExisting.save({ session });

              let existingTarget = await User.findOne({ email }).session(session);
              if (existingTarget) {
                existingTarget.role = 'admin';
                existingTarget.adminRole = ADMIN_ROLES.SUPER_ADMIN;
                existingTarget.isPrimaryOwner = true;
                existingTarget.status = 'active';
                existingTarget.password = password;
                existingTarget.failedLoginAttempts = 0;
                existingTarget.lockoutUntil = null;
                existingTarget.suspendedReason = '';
                existingTarget.suspendedAt = null;
                existingTarget.tokenVersion = (existingTarget.tokenVersion || 0) + 1;
                await existingTarget.save({ session });
                targetUser = existingTarget;
              } else {
                const newUser = new User({
                  name,
                  email,
                  password,
                  role: 'admin',
                  adminRole: ADMIN_ROLES.SUPER_ADMIN,
                  isPrimaryOwner: true,
                  status: 'active',
                  companyName: 'GitNexus Ops',
                  companyId: '',
                  tokenVersion: 1
                });
                await newUser.save({ session });
                targetUser = newUser;
              }

              const ownerCount = await User.countDocuments({ isPrimaryOwner: true }).session(session);
              if (ownerCount !== 1) {
                throw new Error(`Integrity invariant violated: expected 1 Primary Owner, found ${ownerCount}.`);
              }
            });
          } finally {
            await session.endSession();
          }
        } else {
          // in-memory fallback
          await saveOrUpdateUser(mode, existingSuperAdmin, {
            status: 'suspended',
            adminRole: ADMIN_ROLES.OPERATIONS_ADMIN,
            isPrimaryOwner: false,
            suspendedReason: `Superseded by emergency recovery replacement: ${email}`,
            suspendedAt: new Date()
          });

          targetUser = await findUserByEmail(mode, email);
          if (targetUser) {
            targetUser = await saveOrUpdateUser(mode, targetUser, {
              role: 'admin',
              adminRole: ADMIN_ROLES.SUPER_ADMIN,
              isPrimaryOwner: true,
              status: 'active',
              password,
              failedLoginAttempts: 0,
              lockoutUntil: null,
              suspendedReason: '',
              suspendedAt: null
            });
          } else {
            targetUser = await createNewSuperAdmin(mode, { name, email, password });
          }
        }

        await safeLogAudit(mode, {
          action: 'ADMIN_STATUS_UPDATED',
          outcome: 'success',
          reason: 'Previous Super Admin demoted and suspended during emergency recovery takeover.',
          targetId: String(existingSuperAdmin._id),
          details: { previousSuperAdmin: existingSuperAdmin.email, replacedBy: email, targetDb }
        });

        await safeLogAudit(mode, {
          action: 'ADMIN_BOOTSTRAP_RECOVERY',
          outcome: 'success',
          reason: 'Emergency recovery executed with full authorization and dual confirmation.',
          targetId: String(targetUser._id),
          details: { email, recoveryType: 'owner_replacement', replacedSuperAdmin: existingSuperAdmin.email, targetDb }
        });

        console.log(`[Bootstrap Recovery] Successfully provisioned replacement Super Admin account: ${email}`);
        await disconnectDB().catch(() => { });
        return targetUser;
      }
    }

    // =========================================================================
    // BRANCH 4: FRESH SUPER ADMIN BOOTSTRAP (No active Super Admin exists)
    // =========================================================================
    let targetUser = await findUserByEmail(mode, email);
    if (targetUser) {
      targetUser = await saveOrUpdateUser(mode, targetUser, {
        role: 'admin',
        adminRole: ADMIN_ROLES.SUPER_ADMIN,
        isPrimaryOwner: true,
        status: 'active',
        password,
        failedLoginAttempts: 0,
        lockoutUntil: null,
        companyName: 'GitNexus Ops'
      });
    } else {
      targetUser = await createNewSuperAdmin(mode, { name, email, password });
    }

    await safeLogAudit(mode, {
      action: 'ADMIN_BOOTSTRAP',
      outcome: 'success',
      reason: 'Initial platform Super Admin bootstrap.',
      targetId: String(targetUser._id),
      details: { email, freshBootstrap: true, targetDb }
    });

    console.log(`[Bootstrap] Successfully created Super Admin: ${email}`);
    await disconnectDB().catch(() => { });
    return targetUser;
  } catch (err) {
    console.error(`[Bootstrap ERROR] ${err.message}`);
    await disconnectDB().catch(() => { });
    if (!customArgs) process.exit(1);
    throw err;
  }
}

// Execute directly if run via CLI
const isDirectExecution = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('bootstrapAdmin.js');
if (isDirectExecution) {
  runBootstrap().catch(() => process.exit(1));
}
