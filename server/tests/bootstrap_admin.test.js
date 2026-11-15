import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { runBootstrap } from '../src/scripts/bootstrapAdmin.js';
import { connectDB, disconnectDB, getDbName } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';

describe('Super Admin Bootstrap & Recovery Hardening Test', () => {
  before(() => {
    process.env.MONGODB_DB_NAME = 'hirevoxa_qa';
  });

  test('1. Command-line password argument is strictly rejected', async () => {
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

    await assert.rejects(async () => {
      process.env.BOOTSTRAP_ADMIN_PASSWORD = 'short';
      await runBootstrap({
        email: 'qa.test@example.com',
        name: 'Test Admin'
      });
    }, /Invalid password complexity/i);

    delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
  });

  test('3. Single-Super-Admin lock and recovery phrase mechanics against QA DB', async () => {
    // Only run if live DB is connected to hirevoxa_qa
    if (process.env.TEST_WITH_LIVE_DB !== 'true') {
      return; // Skip live Atlas check during unit runs
    }

    await connectDB();
    const dbName = getDbName();
    assert.equal(dbName, 'hirevoxa_qa', 'Connected database must strictly be hirevoxa_qa');

    const testEmail = `qa+superadmin-${Date.now()}@example.com`;
    process.env.BOOTSTRAP_ADMIN_PASSWORD = 'StrongPass#QA2026!';

    try {
      // Check existing super admin
      const existing = await User.findOne({
        role: 'admin',
        adminRole: { $in: ['super_admin', 'owner', null] },
        status: 'active'
      });

      if (existing) {
        // Must fail with lock error when --force-recovery is absent
        await assert.rejects(async () => {
          await runBootstrap({
            email: testEmail,
            name: 'Locked Super Admin'
          });
        }, /Single-Super-Admin lock active/i);

        // When --force-recovery is provided with incorrect confirmation phrase -> rejected
        process.env.CONFIRM_RECOVERY_PHRASE = 'WRONG_PHRASE';
        await assert.rejects(async () => {
          await runBootstrap({
            email: testEmail,
            name: 'Recovery Super Admin',
            'force-recovery': true
          });
        }, /Recovery confirmation phrase mismatch/i);

        delete process.env.CONFIRM_RECOVERY_PHRASE;
      }
    } finally {
      delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
      delete process.env.CONFIRM_RECOVERY_PHRASE;
      await disconnectDB();
    }
  });

  test('4. Production database hirevoxa is blocked by default safety policy without ALLOW_PRODUCTION_BOOTSTRAP', async () => {
    delete process.env.ALLOW_PRODUCTION_BOOTSTRAP;
    process.env.BOOTSTRAP_ADMIN_PASSWORD = 'StrongPass#QA2026!';
    process.env.MONGODB_DB_NAME = 'hirevoxa';

    try {
      await assert.rejects(async () => {
        await runBootstrap({
          email: 'admin.prod@example.com',
          name: 'Production Admin Attempt'
        });
      }, /Production bootstrap prohibited without explicit authorization/i);
    } finally {
      delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
      delete process.env.ALLOW_PRODUCTION_BOOTSTRAP;
      process.env.MONGODB_DB_NAME = 'hirevoxa_qa';
    }
  });
});


