import { test, describe, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  runBootstrap,
  RECOVERY_CONFIRMATION_PHRASE,
  PRODUCTION_OVERRIDE_PHRASE,
  ROLLBACK_CONFIRMATION_PHRASE
} from '../src/scripts/bootstrapAdmin.js';
import { inMemoryStore, defaultUsers } from '../src/services/inMemoryStore.js';
import { ADMIN_ROLES, isSuperAdminUser } from '../src/config/permissions.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Hardened Super Admin Bootstrap, Recovery & Rollback Suite', () => {
  let savedUsers;
  let savedAuditLogs;

  before(() => {
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_IN_MEMORY_DEMO = 'true';
    process.env.REQUIRE_DB = 'false';
  });

  beforeEach(() => {
    // Isolate in-memory store before each test
    savedUsers = JSON.parse(JSON.stringify(inMemoryStore.users || defaultUsers));
    savedAuditLogs = JSON.parse(JSON.stringify(inMemoryStore.auditLogs || []));
    inMemoryStore.users = JSON.parse(JSON.stringify(defaultUsers));
    inMemoryStore.auditLogs = [];
    process.env.TARGET_DB_NAME = 'hirevoxa_qa';
    process.env.BOOTSTRAP_ADMIN_PASSWORD = 'StrongPassword#2026!';
  });

  afterEach(() => {
    inMemoryStore.users = savedUsers;
    inMemoryStore.auditLogs = savedAuditLogs;
    delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
    delete process.env.ALLOW_PRODUCTION_BOOTSTRAP;
    delete process.env.CONFIRM_RECOVERY_PHRASE;
    delete process.env.CONFIRM_PRODUCTION_PHRASE;
    delete process.env.CONFIRM_CURRENT_ADMIN;
    delete process.env.CONFIRM_REPLACEMENT_ADMIN;
    delete process.env.CONFIRM_TARGET_DB;
    delete process.env.CONFIRM_TARGET_ENV;
    delete process.env.CONFIRM_RESTORE_ADMIN;
    delete process.env.TARGET_DB_NAME;
  });

  // =========================================================================
  // 1. Password Arguments & Complexity Validation
  // =========================================================================
  test('1. Command-line password argument is strictly rejected to prevent shell history leaks', async () => {
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'qa.test@example.com',
        name: 'Test Admin',
        password: 'Password123!'
      });
    }, /Command-line password prohibited/i);
  });

  test('2. Missing password or invalid password complexity is rejected', async () => {
    delete process.env.BOOTSTRAP_ADMIN_PASSWORD;

    // Too short
    await assert.rejects(async () => {
      process.env.BOOTSTRAP_ADMIN_PASSWORD = 'short';
      await runBootstrap({
        email: 'qa.test@example.com',
        name: 'Test Admin'
      });
    }, /Invalid password complexity/i);

    // Missing special character
    await assert.rejects(async () => {
      process.env.BOOTSTRAP_ADMIN_PASSWORD = 'Password12345';
      await runBootstrap({
        email: 'qa.test@example.com',
        name: 'Test Admin'
      });
    }, /Invalid password complexity/i);

    // Missing digit
    await assert.rejects(async () => {
      process.env.BOOTSTRAP_ADMIN_PASSWORD = 'Password!Special';
      await runBootstrap({
        email: 'qa.test@example.com',
        name: 'Test Admin'
      });
    }, /Invalid password complexity/i);
  });

  // =========================================================================
  // 3. Normal Bootstrap with Existing Super Admin (Single Super Admin Lock)
  // =========================================================================
  test('3. Normal bootstrap when a Super Admin already exists: Single-Super-Admin lock enforced', async () => {
    const existing = inMemoryStore.users.find((u) => isSuperAdminUser(u) && u.status === 'active');
    assert.ok(existing, 'Active Super Admin must exist in test fixture');

    await assert.rejects(async () => {
      await runBootstrap({
        email: 'new_candidate_admin@gitnexus.com',
        name: 'Attempted Super Admin'
      });
    }, /Single-Super-Admin lock active/i);

    // Assert existing super admin is untouched
    const current = inMemoryStore.users.find((u) => isSuperAdminUser(u) && u.status === 'active');
    assert.equal(current.email, existing.email);
    assert.equal(current.status, 'active');

    // Assert audit log was recorded for the failed attempt
    const audit = inMemoryStore.auditLogs.find((l) => l.action === 'ADMIN_BOOTSTRAP_ATTEMPT');
    assert.ok(audit, 'Audit log must record locked bootstrap attempt');
    assert.equal(audit.outcome, 'failure');
  });

  // =========================================================================
  // 4. Unauthorized Recovery Attempts
  // =========================================================================
  test('4. Unauthorized recovery attempt without required flags or phrases is rejected and audited', async () => {
    const existing = inMemoryStore.users.find((u) => isSuperAdminUser(u) && u.status === 'active');

    // 4A: Attempting recovery with a DIFFERENT email without --replace-super-admin flag
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'attacker@evil.internal',
        name: 'Malicious Takeover',
        'force-recovery': true
      });
    }, /Super Admin replacement blocked: requested email does not match existing Super Admin/i);

    const auditBlocked = inMemoryStore.auditLogs.find(
      (l) => l.action === 'ADMIN_BOOTSTRAP_RECOVERY_ATTEMPT' && l.outcome === 'failure'
    );
    assert.ok(auditBlocked, 'Audit log must capture blocked recovery attempt without replacement flag');

    // 4B: Providing --replace-super-admin but incorrect confirmation phrase
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'replacement@gitnexus.com',
        name: 'Replacement Admin',
        'force-recovery': true,
        'replace-super-admin': true,
        'confirm-current-admin': existing.email,
        'confirm-replacement-admin': 'replacement@gitnexus.com',
        'confirm-target-db': 'hirevoxa_qa',
        'confirm-target-env': 'test',
        'confirm-phrase': 'WRONG_CONFIRMATION_PHRASE'
      });
    }, /Recovery confirmation phrase mismatch/i);

    const auditPhraseMismatch = inMemoryStore.auditLogs.find(
      (l) => l.reason.includes('phrase mismatch') && l.outcome === 'failure'
    );
    assert.ok(auditPhraseMismatch, 'Audit log must record recovery phrase mismatch failure');
  });

  // =========================================================================
  // 5. Recovery Confirmation Checks (Identity, DB, Env Mismatches)
  // =========================================================================
  test('5. Recovery with incorrect confirmations (current admin, replacement admin, env) is rejected and audited', async () => {
    const existing = inMemoryStore.users.find((u) => isSuperAdminUser(u) && u.status === 'active');

    // 5A: Current admin confirmation mismatch
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'replacement@gitnexus.com',
        'force-recovery': true,
        'replace-super-admin': true,
        'confirm-current-admin': 'wrong_current@gitnexus.com',
        'confirm-replacement-admin': 'replacement@gitnexus.com',
        'confirm-target-db': 'hirevoxa_qa',
        'confirm-target-env': 'test',
        'confirm-phrase': RECOVERY_CONFIRMATION_PHRASE
      });
    }, /Current administrator identity does not match existing Super Admin/i);

    // 5B: Replacement admin confirmation mismatch
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'replacement@gitnexus.com',
        'force-recovery': true,
        'replace-super-admin': true,
        'confirm-current-admin': existing.email,
        'confirm-replacement-admin': 'different_email@gitnexus.com',
        'confirm-target-db': 'hirevoxa_qa',
        'confirm-target-env': 'test',
        'confirm-phrase': RECOVERY_CONFIRMATION_PHRASE
      });
    }, /Replacement administrator identity does not match requested email/i);

    // 5C: Target environment confirmation mismatch
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'replacement@gitnexus.com',
        'force-recovery': true,
        'replace-super-admin': true,
        'confirm-current-admin': existing.email,
        'confirm-replacement-admin': 'replacement@gitnexus.com',
        'confirm-target-db': 'hirevoxa_qa',
        'confirm-target-env': 'production', // Mismatch against 'test'
        'confirm-phrase': RECOVERY_CONFIRMATION_PHRASE
      });
    }, /Target environment does not match active environment/i);
  });

  // =========================================================================
  // 6. Wrong Database Confirmation
  // =========================================================================
  test('6. Recovery with wrong database confirmation is rejected and audited', async () => {
    const existing = inMemoryStore.users.find((u) => isSuperAdminUser(u) && u.status === 'active');

    await assert.rejects(async () => {
      await runBootstrap({
        email: existing.email,
        'force-recovery': true,
        'confirm-target-db': 'wrong_db_name',
        'confirm-target-env': 'test',
        'confirm-phrase': RECOVERY_CONFIRMATION_PHRASE
      });
    }, /Target database does not match connected database/i);

    const auditDbMismatch = inMemoryStore.auditLogs.find(
      (l) => l.reason.includes('Target database confirmation mismatch') && l.outcome === 'failure'
    );
    assert.ok(auditDbMismatch, 'Audit log must record database confirmation mismatch failure');
  });

  // =========================================================================
  // 7. QA Recovery for Existing Super Admin (Credential Recovery)
  // =========================================================================
  test('7. QA recovery succeeds for existing Super Admin credential reset with valid confirmations', async () => {
    const existing = inMemoryStore.users.find((u) => isSuperAdminUser(u) && u.status === 'active');

    const result = await runBootstrap({
      email: existing.email,
      'force-recovery': true,
      'confirm-target-db': 'hirevoxa_qa',
      'confirm-target-env': 'test',
      'confirm-phrase': RECOVERY_CONFIRMATION_PHRASE
    });

    assert.ok(result);
    assert.equal(result.email, existing.email);
    assert.equal(result.status, 'active');
    assert.equal(result.adminRole, ADMIN_ROLES.SUPER_ADMIN);

    // Verify exactly one active Super Admin remains
    const activeSuperAdmins = inMemoryStore.users.filter((u) => isSuperAdminUser(u) && u.status === 'active');
    assert.equal(activeSuperAdmins.length, 1);

    // Verify audit log
    const audit = inMemoryStore.auditLogs.find(
      (l) => l.action === 'ADMIN_BOOTSTRAP_RECOVERY' && l.outcome === 'success'
    );
    assert.ok(audit, 'Audit log must record successful credential recovery');
    assert.equal(audit.details.recoveryType, 'credential_reset');
  });

  // =========================================================================
  // 8. Production Recovery Safeguards (Env Var Alone is NOT Sufficient)
  // =========================================================================
  test('8. Production recovery safeguards block execution unless all multi-factor requirements pass', async () => {
    process.env.TARGET_DB_NAME = 'hirevoxa'; // Target production database

    // 8A: Neither env var nor CLI flag set -> Rejected
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'prod.admin@gitnexus.com'
      });
    }, /Production bootstrap prohibited without explicit authorization: Missing mandatory environment variable ALLOW_PRODUCTION_BOOTSTRAP=true/i);

    // 8B: Setting ONLY ALLOW_PRODUCTION_BOOTSTRAP=true (env var alone) -> MUST STILL BE REJECTED!
    process.env.ALLOW_PRODUCTION_BOOTSTRAP = 'true';
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'prod.admin@gitnexus.com'
      });
    }, /An environment variable alone is not sufficient protection/i);

    // 8C: Setting ONLY --production-emergency-override without env var -> Rejected
    delete process.env.ALLOW_PRODUCTION_BOOTSTRAP;
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'prod.admin@gitnexus.com',
        'production-emergency-override': true
      });
    }, /Missing mandatory environment variable ALLOW_PRODUCTION_BOOTSTRAP=true/i);

    // 8D: Both set, but missing production confirmation phrase -> Rejected
    process.env.ALLOW_PRODUCTION_BOOTSTRAP = 'true';
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'prod.admin@gitnexus.com',
        'production-emergency-override': true,
        'confirm-production-phrase': 'WRONG_PROD_PHRASE'
      });
    }, /Production emergency confirmation phrase mismatch/i);

    // 8E: Target database confirmation mismatch (confirming 'hirevoxa_qa' on production 'hirevoxa') -> Rejected
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'prod.admin@gitnexus.com',
        'production-emergency-override': true,
        'confirm-production-phrase': PRODUCTION_OVERRIDE_PHRASE,
        'confirm-target-db': 'hirevoxa_qa', // Mismatch!
        'confirm-target-env': 'production'
      });
    }, /Target database confirmation must explicitly match 'hirevoxa'/i);

    // 8F: Target environment confirmation mismatch -> Rejected
    await assert.rejects(async () => {
      await runBootstrap({
        email: 'prod.admin@gitnexus.com',
        'production-emergency-override': true,
        'confirm-production-phrase': PRODUCTION_OVERRIDE_PHRASE,
        'confirm-target-db': 'hirevoxa',
        'confirm-target-env': 'development' // Mismatch!
      });
    }, /Target environment confirmation must explicitly match 'production'/i);
  });

  // =========================================================================
  // 9. Existing Super Admin Preservation & Single Owner Invariant
  // =========================================================================
  test('9. Super Admin replacement preserves existing Super Admin record & maintains single active owner invariant', async () => {
    const existing = inMemoryStore.users.find((u) => isSuperAdminUser(u) && u.status === 'active');
    const newOwnerEmail = 'replacement.superadmin@gitnexus.com';

    const newOwner = await runBootstrap({
      email: newOwnerEmail,
      name: 'New Platform Owner',
      'force-recovery': true,
      'replace-super-admin': true,
      'confirm-current-admin': existing.email,
      'confirm-replacement-admin': newOwnerEmail,
      'confirm-target-db': 'hirevoxa_qa',
      'confirm-target-env': 'test',
      'confirm-phrase': RECOVERY_CONFIRMATION_PHRASE
    });

    assert.ok(newOwner);
    assert.equal(newOwner.email, newOwnerEmail);
    assert.equal(newOwner.adminRole, ADMIN_ROLES.SUPER_ADMIN);
    assert.equal(newOwner.status, 'active');

    // Existing super admin must NOT be deleted: demoted to operations_admin and suspended
    const previousAdmin = inMemoryStore.users.find((u) => u.email === existing.email);
    assert.ok(previousAdmin, 'Previous Super Admin record must be preserved in database');
    assert.equal(previousAdmin.status, 'suspended', 'Previous Super Admin must be suspended');
    assert.equal(previousAdmin.adminRole, ADMIN_ROLES.OPERATIONS_ADMIN, 'Previous Super Admin must be demoted');
    assert.match(previousAdmin.suspendedReason, /Superseded by emergency recovery/i);

    // Invariant Check: Exactly ONE active Super Admin exists in the entire system
    const activeSuperAdmins = inMemoryStore.users.filter((u) => isSuperAdminUser(u) && u.status === 'active');
    assert.equal(activeSuperAdmins.length, 1, 'Platform must strictly have exactly ONE active Super Admin');
    assert.equal(activeSuperAdmins[0].email, newOwnerEmail);
  });

  // =========================================================================
  // 10. Recovery Rollback Procedure
  // =========================================================================
  test('10. Recovery rollback restores original Super Admin and demotes replacement with audit logging', async () => {
    const originalEmail = 'owner@hirevoxa.internal';
    const temporaryEmail = 'temp.takeover@gitnexus.com';

    // Step A: Perform replacement
    await runBootstrap({
      email: temporaryEmail,
      name: 'Temporary Owner',
      'force-recovery': true,
      'replace-super-admin': true,
      'confirm-current-admin': originalEmail,
      'confirm-replacement-admin': temporaryEmail,
      'confirm-target-db': 'hirevoxa_qa',
      'confirm-target-env': 'test',
      'confirm-phrase': RECOVERY_CONFIRMATION_PHRASE
    });

    // Step B: Attempt rollback with invalid confirmation phrase -> Rejected
    await assert.rejects(async () => {
      await runBootstrap({
        rollback: true,
        'restore-admin': originalEmail,
        'confirm-current-admin': temporaryEmail,
        'confirm-restore-admin': originalEmail,
        'confirm-target-db': 'hirevoxa_qa',
        'confirm-target-env': 'test',
        'confirm-phrase': 'INVALID_ROLLBACK_PHRASE'
      });
    }, /Rollback confirmation phrase mismatch/i);

    // Step C: Authorized rollback execution
    const restoredAdmin = await runBootstrap({
      rollback: true,
      'restore-admin': originalEmail,
      'confirm-current-admin': temporaryEmail,
      'confirm-restore-admin': originalEmail,
      'confirm-target-db': 'hirevoxa_qa',
      'confirm-target-env': 'test',
      'confirm-phrase': ROLLBACK_CONFIRMATION_PHRASE
    });

    assert.ok(restoredAdmin);
    assert.equal(restoredAdmin.email, originalEmail);
    assert.equal(restoredAdmin.status, 'active');
    assert.equal(restoredAdmin.adminRole, ADMIN_ROLES.SUPER_ADMIN);

    // Temporary owner must now be demoted and suspended
    const tempUser = inMemoryStore.users.find((u) => u.email === temporaryEmail);
    assert.equal(tempUser.status, 'suspended');
    assert.equal(tempUser.adminRole, ADMIN_ROLES.OPERATIONS_ADMIN);

    // Invariant Check: Exactly ONE active Super Admin exists in the entire system
    const activeSuperAdmins = inMemoryStore.users.filter((u) => isSuperAdminUser(u) && u.status === 'active');
    assert.equal(activeSuperAdmins.length, 1);
    assert.equal(activeSuperAdmins[0].email, originalEmail);

    // Audit logs verify rollback event
    const rollbackAudit = inMemoryStore.auditLogs.find(
      (l) => l.action === 'ADMIN_RECOVERY_ROLLBACK' && l.outcome === 'success'
    );
    assert.ok(rollbackAudit, 'Audit log must record ADMIN_RECOVERY_ROLLBACK');
    assert.equal(rollbackAudit.details.restoredAdmin, originalEmail);
    assert.equal(rollbackAudit.details.demotedAdmin, temporaryEmail);
  });

  // =========================================================================
  // 11. Zero Credential / Hash Exposure in Audit Logs
  // =========================================================================
  test('11. Zero credential leakage: audit log entries never expose passwords, tokens, or hashes', async () => {
    // Perform operations to populate audit logs
    const existing = inMemoryStore.users.find((u) => isSuperAdminUser(u) && u.status === 'active');
    await runBootstrap({
      email: existing.email,
      'force-recovery': true,
      'confirm-target-db': 'hirevoxa_qa',
      'confirm-target-env': 'test',
      'confirm-phrase': RECOVERY_CONFIRMATION_PHRASE
    });

    assert.ok(inMemoryStore.auditLogs.length > 0, 'Audit logs must exist');

    for (const log of inMemoryStore.auditLogs) {
      const detailsStr = JSON.stringify(log.details || {});
      const reasonStr = log.reason || '';

      // Must never contain plain passwords or password hashes
      assert.doesNotMatch(detailsStr, /StrongPassword#2026!/);
      assert.doesNotMatch(reasonStr, /StrongPassword#2026!/);
      assert.doesNotMatch(detailsStr, /\$2[aby]\$\d{2}\$[./0-9A-Za-z]{53}/); // Bcrypt hash regex

      // Keys with password or token must be [REDACTED] or absent
      if (log.details && log.details.password) {
        assert.equal(log.details.password, '[REDACTED]');
      }
      if (log.details && log.details.token) {
        assert.equal(log.details.token, '[REDACTED]');
      }
    }
  });

  // =========================================================================
  // 12. Architectural Safety: Zero Public API or Route Exposure
  // =========================================================================
  test('12. Architectural safety: zero public APIs, HTTP routes, or controllers expose bootstrap or recovery', () => {
    const routesDir = path.resolve(__dirname, '../src/routes');
    const controllersDir = path.resolve(__dirname, '../src/controllers');

    const checkFiles = (dir) => {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          checkFiles(fullPath);
        } else if (file.endsWith('.js')) {
          const content = fs.readFileSync(fullPath, 'utf8');
          assert.doesNotMatch(
            content,
            /runBootstrap/i,
            `File ${file} must never import or invoke runBootstrap`
          );
          assert.doesNotMatch(
            content,
            /--force-recovery/i,
            `File ${file} must never reference --force-recovery`
          );
          assert.doesNotMatch(
            content,
            /CONFIRM_RECOVERY_OVERWRITE_OWNER/i,
            `File ${file} must never reference recovery confirmation phrases`
          );
        }
      }
    };

    checkFiles(routesDir);
    checkFiles(controllersDir);
  });
});
