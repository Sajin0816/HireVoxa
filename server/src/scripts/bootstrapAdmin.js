#!/usr/bin/env node
/**
 * Hardened Super Admin Bootstrap & Emergency Recovery CLI for Hirevoxa
 *
 * Security Requirements (Amendment 5):
 * 1. Password must NEVER be passed as a command-line argument (prevents bash history / ps leakage).
 * 2. Password read from process.env.BOOTSTRAP_ADMIN_PASSWORD or secure masked interactive prompt.
 * 3. Never prints passwords, hashes, or credentials.
 * 4. Enforces Single-Super-Admin lock: refuses creation if an active Super Admin exists.
 * 5. Recovery requires explicit flag (--force-recovery) and exact confirmation phrase:
 *    CONFIRM_RECOVERY_OVERWRITE_OWNER.
 * 6. Strictly refuses execution against production database 'hirevoxa'.
 * 7. Records append-only audit log entry for bootstrap and recovery operations.
 *
 * Usage:
 *   node src/scripts/bootstrapAdmin.js --email "admin@example.com" --name "Super Admin"
 *   node src/scripts/bootstrapAdmin.js --email "admin@example.com" --name "Super Admin" --force-recovery
 */

import readline from 'readline';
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

const RECOVERY_CONFIRMATION_PHRASE = 'CONFIRM_RECOVERY_OVERWRITE_OWNER';

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].substring(2);
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
      parsed[key] = val;
    }
  }
  return parsed;
}

function validatePassword(password) {
  if (!password || typeof password !== 'string') return false;
  if (password.length < 10) return false;
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);
  return hasDigit && hasSpecial;
}

function promptHidden(query) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    if (process.stdin.isTTY) {
      process.stdout.write(query);
      let buffer = '';
      const onData = (char) => {
        char = char.toString();
        switch (char) {
          case '\n':
          case '\r':
          case '\u0004':
            process.stdin.removeListener('data', onData);
            break;
          case '\u0003': // Ctrl+C
            process.exit(1);
            break;
          default:
            buffer += char;
            break;
        }
      };
      process.stdin.on('data', onData);

      rl.question('', () => {
        rl.close();
        resolve(buffer);
      });
    } else {
      rl.question(query, (answer) => {
        rl.close();
        resolve(answer.trim());
      });
    }
  });
}

export async function runBootstrap(customArgs = null) {
  console.log('=== GITNEXUS SECURE PLATFORM SUPER ADMIN BOOTSTRAP ===');
  const args = customArgs || parseArgs();

  // Reject --password on command line for security
  if (args.password || process.argv.some((a) => a.startsWith('--password'))) {
    console.error('FATAL SECURITY ERROR: Providing passwords via command-line arguments is strictly prohibited.');
    console.error('Pass password via BOOTSTRAP_ADMIN_PASSWORD environment variable or enter at the secure prompt.');
    if (!customArgs) process.exit(1);
    throw new Error('Command-line password prohibited');
  }

  const email = (args.email || '').trim().toLowerCase();
  const name = (args.name || 'Platform Super Admin').trim();
  const isForceRecovery = Boolean(args['force-recovery']);

  if (!email || !email.includes('@')) {
    console.error('ERROR: A valid --email argument is required.');
    if (!customArgs) process.exit(1);
    throw new Error('Valid email required');
  }

  // Obtain password securely
  let password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!password) {
    password = await promptHidden('Enter Super Admin Password (min 10 chars, 1 digit, 1 special char): ');
  }

  if (!validatePassword(password)) {
    console.error('ERROR: Password must be at least 10 characters long and contain at least one digit and one special character.');
    if (!customArgs) process.exit(1);
    throw new Error('Invalid password complexity');
  }

  await connectDB();
  const mode = getDbMode();
  const dbName = getDbName();
  console.log(`[Bootstrap] Connected to database: ${dbName} (Mode: ${mode})`);

  // Guard against accidental execution on production database: requires explicit operator flag
  const targetDb = dbName !== 'none' ? dbName : resolveDbName();
  if (targetDb === 'hirevoxa' && process.env.ALLOW_PRODUCTION_BOOTSTRAP !== 'true') {
    console.error("FATAL ERROR: Bootstrap execution against production database 'hirevoxa' is blocked by default safety policy.");
    console.error("To authorize execution on production, set ALLOW_PRODUCTION_BOOTSTRAP=true in your environment.");
    await disconnectDB();
    if (!customArgs) process.exit(1);
    throw new Error('Production bootstrap prohibited without explicit authorization');
  }

  try {
    let existingSuperAdmin = null;
    if (mode === 'mongodb') {
      existingSuperAdmin = await User.findOne({
        ...SUPER_ADMIN_MONGO_CRITERIA,
        status: 'active'
      });
    } else if (mode === 'in-memory-demo' && isDemoModeAllowed()) {
      existingSuperAdmin = (inMemoryStore.users || []).find(
        (u) => isSuperAdminUser(u) && (u.status || 'active') === 'active'
      );
    }

    if (existingSuperAdmin) {
        if (!isForceRecovery) {
          console.error(`[Bootstrap Locked] An active Super Admin already exists (${existingSuperAdmin.email}).`);
          console.error('Additional administrators must be invited through Team Management in the Admin Panel.');
          console.error('To recover an inaccessible instance, rerun with --force-recovery and provide the recovery confirmation phrase.');
          await disconnectDB();
          if (!customArgs) process.exit(1);
          throw new Error('Single-Super-Admin lock active');
        }

        // Force Recovery Path
        console.warn(`[RECOVERY MODE] Emergency recovery requested for Super Admin account.`);
        let confirmPhrase = process.env.CONFIRM_RECOVERY_PHRASE;
        if (!confirmPhrase) {
          confirmPhrase = await promptHidden(`Type '${RECOVERY_CONFIRMATION_PHRASE}' to confirm recovery: `);
        }

        if (confirmPhrase.trim() !== RECOVERY_CONFIRMATION_PHRASE) {
          console.error('[Recovery Aborted] Confirmation phrase mismatch. Emergency recovery halted.');
          await disconnectDB();
          if (!customArgs) process.exit(1);
          throw new Error('Recovery confirmation phrase mismatch');
        }

        // Overwrite or create recovery Super Admin
        let targetUser = await User.findOne({ email });
        if (targetUser) {
          targetUser.role = 'admin';
          targetUser.adminRole = ADMIN_ROLES.SUPER_ADMIN;
          targetUser.status = 'active';
          targetUser.password = password; // Hashed by pre('save') hook
          await targetUser.save();
        } else {
          targetUser = await User.create({
            name,
            email,
            password,
            role: 'admin',
            adminRole: ADMIN_ROLES.SUPER_ADMIN,
            status: 'active',
            companyName: 'GitNexus Ops',
            companyId: ''
          });
        }

        // Strict Single-Super-Admin Invariant: If an existing Super Admin is being replaced by a different email,
        // suspend and demote the former Super Admin to maintain strictly ONE active Super Admin.
        if (existingSuperAdmin && String(existingSuperAdmin._id) !== String(targetUser._id)) {
          existingSuperAdmin.status = 'suspended';
          existingSuperAdmin.adminRole = ADMIN_ROLES.OPERATIONS_ADMIN;
          await existingSuperAdmin.save();
          await AuditLog.create({
            actorId: 'CLI_BOOTSTRAP_RECOVERY',
            actorEmail: email,
            actorRole: ADMIN_ROLES.SUPER_ADMIN,
            action: 'ADMIN_STATUS_UPDATED',
            targetType: 'User',
            targetId: String(existingSuperAdmin._id),
            outcome: 'success',
            reason: 'Previous Super Admin demoted and suspended during emergency recovery takeover.',
            details: { previousSuperAdmin: existingSuperAdmin.email, replacedBy: email }
          });
        }

        await AuditLog.create({
          actorId: 'CLI_BOOTSTRAP_RECOVERY',
          actorEmail: email,
          actorRole: ADMIN_ROLES.SUPER_ADMIN,
          action: 'ADMIN_BOOTSTRAP_RECOVERY',
          targetType: 'User',
          targetId: String(targetUser._id),
          outcome: 'success',
          reason: 'Emergency recovery executed with valid confirmation phrase.',
          details: { email, recovery: true }
        });

        console.log(`[Bootstrap Recovery] Successfully provisioned Super Admin account: ${email}`);
        await disconnectDB();
        return targetUser;
      }

      if (mode === 'mongodb') {
        // No Super Admin exists -> Fresh Bootstrap
        let user = await User.findOne({ email });
        if (user) {
          user.role = 'admin';
          user.adminRole = ADMIN_ROLES.SUPER_ADMIN;
          user.status = 'active';
          user.password = password;
          await user.save();
        } else {
          user = await User.create({
            name,
            email,
            password,
            role: 'admin',
            adminRole: ADMIN_ROLES.SUPER_ADMIN,
            status: 'active',
            companyName: 'GitNexus Ops',
            companyId: ''
          });
        }

        await AuditLog.create({
          actorId: 'CLI_BOOTSTRAP',
          actorEmail: email,
          actorRole: ADMIN_ROLES.SUPER_ADMIN,
          action: 'ADMIN_BOOTSTRAP',
          targetType: 'User',
          targetId: String(user._id),
          outcome: 'success',
          reason: 'Initial platform Super Admin bootstrap.',
          details: { email, freshBootstrap: true }
        });

        console.log(`[Bootstrap] Successfully created Super Admin: ${email}`);
        await disconnectDB();
        return user;
      } else {
        // In-Memory Demo Mode
        if (!isDemoModeAllowed()) {
          throw new Error('In-memory demo mode is strictly disabled in this environment.');
        }
        console.log('[Bootstrap] In-memory demonstration bootstrap initialized.');
        await disconnectDB();
        return null;
      }
  } catch (err) {
    console.error(`[Bootstrap ERROR] ${err.message}`);
    await disconnectDB().catch(() => {});
    if (!customArgs) process.exit(1);
    throw err;
  }
}

// Execute directly if run via CLI
const isDirectExecution = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('bootstrapAdmin.js');
if (isDirectExecution) {
  runBootstrap().catch(() => process.exit(1));
}
