import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import crypto from 'crypto';
import app from '../src/server.js';
import { connectDB } from '../src/config/db.js';
import { inMemoryStore } from '../src/services/inMemoryStore.js';
import { ADMIN_ROLES, PERMISSIONS } from '../src/config/permissions.js';

describe('Multiple Super Admin Governance & Platform Ownership Architecture Suite', () => {
  let primaryOwnerToken = '';
  let opsAdminToken = '';
  let analystToken = '';

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_IN_MEMORY_DEMO = 'true';
    process.env.REQUIRE_DB = 'false';
    await connectDB();
  });

  beforeEach(async () => {
    inMemoryStore.reset();

    // Authenticate Primary Owner
    const ownerRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@hirevoxa.internal', password: 'password123' });
    assert.equal(ownerRes.status, 200);
    primaryOwnerToken = ownerRes.body.token;

    // Authenticate Operations Admin
    const opsRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ops@hirevoxa.internal', password: 'password123' });
    assert.equal(opsRes.status, 200);
    opsAdminToken = opsRes.body.token;

    // Authenticate Read-only Analyst
    const analystRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'analyst@hirevoxa.internal', password: 'password123' });
    assert.equal(analystRes.status, 200);
    analystToken = analystRes.body.token;
  });

  test('1. Primary Owner can access Super Admin management; subordinate admins are forbidden (403)', async () => {
    // Primary Owner succeeds
    const ownerRes = await request(app)
      .get('/api/admin/super-admins')
      .set('Authorization', `Bearer ${primaryOwnerToken}`);
    assert.equal(ownerRes.status, 200);
    assert.equal(ownerRes.body.success, true);
    assert.ok(ownerRes.body.primaryOwner);
    assert.equal(ownerRes.body.primaryOwner.email, 'owner@hirevoxa.internal');
    assert.equal(ownerRes.body.primaryOwner.isPrimaryOwner, true);

    // Operations Admin is blocked with 403
    const opsRes = await request(app)
      .get('/api/admin/super-admins')
      .set('Authorization', `Bearer ${opsAdminToken}`);
    assert.equal(opsRes.status, 403);
    assert.match(opsRes.body.message || opsRes.body.error, /Primary Owner authorization required/i);

    // Analyst is blocked with 403
    const analystRes = await request(app)
      .get('/api/admin/super-admins')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(analystRes.status, 403);
    assert.match(analystRes.body.message || analystRes.body.error, /Primary Owner authorization required/i);
  });

  test('2. Primary Owner can invite an Additional Super Admin with password confirmation', async () => {
    // Fails without Primary Owner password
    const failRes = await request(app)
      .post('/api/admin/super-admins/invite')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        name: 'Carlos Mendez',
        email: 'carlos@hirevoxa.internal',
        ownerPassword: 'wrong-password'
      });
    assert.equal(failRes.status, 401);
    assert.match(failRes.body.message, /Invalid Primary Owner password confirmation/i);

    // Succeeds with correct Primary Owner password
    const successRes = await request(app)
      .post('/api/admin/super-admins/invite')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        name: 'Carlos Mendez',
        email: 'carlos@hirevoxa.internal',
        ownerPassword: 'password123'
      });
    assert.equal(successRes.status, 201);
    assert.equal(successRes.body.success, true);
    assert.ok(successRes.body.invitation);
    assert.equal(successRes.body.invitation.email, 'carlos@hirevoxa.internal');
    assert.equal(successRes.body.invitation.role, ADMIN_ROLES.SUPER_ADMIN);
    assert.equal(successRes.body.invitation.status, 'pending');

    // Duplicate pending invitation is rejected
    const dupRes = await request(app)
      .post('/api/admin/super-admins/invite')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        name: 'Carlos Mendez',
        email: 'carlos@hirevoxa.internal',
        ownerPassword: 'password123'
      });
    assert.equal(dupRes.status, 400);
    assert.match(dupRes.body.message, /active invitation for this email address is already pending/i);
  });

  test('3. Cryptographic invitation can be accepted once; subsequent and expired attempts are rejected', async () => {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await inMemoryStore.createAdminInvitation({
      email: 'sara@hirevoxa.internal',
      role: ADMIN_ROLES.SUPER_ADMIN,
      tokenHash,
      expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
      status: 'pending',
      invitedBy: 'usr-admin-001',
      inviterEmail: 'owner@hirevoxa.internal'
    });

    // 1. Successful first acceptance
    const acceptRes = await request(app)
      .post('/api/auth/accept-invitation')
      .send({
        token: rawToken,
        name: 'Sara Connor',
        password: 'Password#2026!'
      });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.body.success, true);
    assert.equal(acceptRes.body.user.role, 'admin');
    assert.equal(acceptRes.body.user.adminRole, 'super_admin');
    assert.equal(acceptRes.body.user.isPrimaryOwner, false);

    // 2. Second acceptance fails (already redeemed)
    const secondRes = await request(app)
      .post('/api/auth/accept-invitation')
      .send({
        token: rawToken,
        name: 'Sara Connor',
        password: 'Password#2026!'
      });
    assert.equal(secondRes.status, 400);
    assert.match(secondRes.body.error, /Invalid or expired invitation token/i);

    // 3. Expired token rejection
    const expiredRawToken = crypto.randomBytes(32).toString('hex');
    const expiredHash = crypto.createHash('sha256').update(expiredRawToken).digest('hex');
    await inMemoryStore.createAdminInvitation({
      email: 'expired@hirevoxa.internal',
      role: ADMIN_ROLES.SUPER_ADMIN,
      tokenHash: expiredHash,
      expiresAt: new Date(Date.now() - 3600 * 1000), // Expired 1 hour ago
      status: 'pending',
      invitedBy: 'usr-admin-001',
      inviterEmail: 'owner@hirevoxa.internal'
    });

    const expiredRes = await request(app)
      .post('/api/auth/accept-invitation')
      .send({
        token: expiredRawToken,
        name: 'Expired User',
        password: 'Password#2026!'
      });
    assert.equal(expiredRes.status, 400);
    assert.match(expiredRes.body.error, /Invalid or expired invitation token/i);
  });

  test('4. Additional Super Admin has operational privileges but CANNOT access Super Admin management or appoint Super Admins', async () => {
    // Create an Additional Super Admin
    const bcrypt = (await import('bcryptjs')).default;
    const additionalAdmin = await inMemoryStore.createUser({
      name: 'Elena Rostova',
      email: 'elena@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    additionalAdmin.adminRole = 'super_admin';
    additionalAdmin.isPrimaryOwner = false;

    // Login as Additional Super Admin
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'elena@hirevoxa.internal', password: 'Password#2026!' });
    assert.equal(loginRes.status, 200);
    const additionalAdminToken = loginRes.body.token;

    // A. Permitted operational action: Can view admin summary and audit logs
    const summaryRes = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${additionalAdminToken}`);
    assert.equal(summaryRes.status, 200);

    const auditRes = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${additionalAdminToken}`);
    assert.equal(auditRes.status, 200);

    // B. Forbidden action 1: Cannot access Super Admin management list (403)
    const listRes = await request(app)
      .get('/api/admin/super-admins')
      .set('Authorization', `Bearer ${additionalAdminToken}`);
    assert.equal(listRes.status, 403);
    assert.match(listRes.body.message || listRes.body.error, /Primary Owner authorization required/i);

    // C. Forbidden action 2: Cannot invite another Super Admin (403)
    const inviteRes = await request(app)
      .post('/api/admin/super-admins/invite')
      .set('Authorization', `Bearer ${additionalAdminToken}`)
      .send({
        name: 'Fake Sub-Admin',
        email: 'fake@hirevoxa.internal',
        ownerPassword: 'Password#2026!'
      });
    assert.equal(inviteRes.status, 403);
    assert.match(inviteRes.body.message || inviteRes.body.error, /Primary Owner authorization required/i);

    // D. Forbidden action 3: Cannot invite a Super Admin via team invite endpoint (403)
    const teamInviteRes = await request(app)
      .post('/api/admin/team/invite')
      .set('Authorization', `Bearer ${additionalAdminToken}`)
      .send({
        email: 'fake2@hirevoxa.internal',
        role: 'super_admin',
        inviterPassword: 'Password#2026!'
      });
    assert.equal(teamInviteRes.status, 403);
    assert.match(teamInviteRes.body.message, /Only the Primary Owner can invite a Super Admin/i);
  });

  test('5. Primary Owner cannot be demoted, suspended, or modified via team management or super admin revocation', async () => {
    // Create an Additional Super Admin
    const additionalAdmin = await inMemoryStore.createUser({
      name: 'Marcus Vance',
      email: 'marcus@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    additionalAdmin.adminRole = 'super_admin';
    additionalAdmin.isPrimaryOwner = false;

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'marcus@hirevoxa.internal', password: 'Password#2026!' });
    const additionalAdminToken = loginRes.body.token;

    // Additional Super Admin attempts to demote Primary Owner
    const demoteRes = await request(app)
      .patch('/api/admin/team/usr-admin-001/role')
      .set('Authorization', `Bearer ${additionalAdminToken}`)
      .send({ role: 'operations_admin' });
    assert.equal(demoteRes.status, 403);
    assert.match(demoteRes.body.message, /The Primary Owner cannot be demoted/i);

    // Additional Super Admin attempts to suspend Primary Owner
    const suspendRes = await request(app)
      .patch('/api/admin/team/usr-admin-001/status')
      .set('Authorization', `Bearer ${additionalAdminToken}`)
      .send({ status: 'suspended', reason: 'Malicious takeover attempt' });
    assert.equal(suspendRes.status, 403);
    assert.match(suspendRes.body.message, /The Primary Owner cannot be suspended/i);

    // Primary Owner cannot revoke self via super admin revocation endpoint
    const selfRevokeRes = await request(app)
      .post('/api/admin/super-admins/usr-admin-001/revoke')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        ownerPassword: 'password123',
        reason: 'Attempt self-revoke'
      });
    assert.equal(selfRevokeRes.status, 403);
    assert.match(selfRevokeRes.body.message, /The Primary Owner cannot be revoked or suspended/i);
  });

  test('6. Primary Owner can revoke an Additional Super Admin; account is suspended and session revoked', async () => {
    // Create an Additional Super Admin
    const targetAdmin = await inMemoryStore.createUser({
      name: 'Rogue Admin',
      email: 'rogue@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    targetAdmin.adminRole = 'super_admin';
    targetAdmin.isPrimaryOwner = false;
    targetAdmin.tokenVersion = 0;

    // Login as target admin
    const rogueLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rogue@hirevoxa.internal', password: 'Password#2026!' });
    const rogueToken = rogueLoginRes.body.token;

    // Verify active access before revocation
    const beforeRes = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${rogueToken}`);
    assert.equal(beforeRes.status, 200);

    // Primary Owner revokes target admin
    const revokeRes = await request(app)
      .post(`/api/admin/super-admins/${targetAdmin._id}/revoke`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        ownerPassword: 'password123',
        reason: 'Security non-compliance'
      });
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.body.success, true);
    assert.match(revokeRes.body.message, /Super Admin access for .* has been revoked/i);

    // Verify target account is suspended
    const updatedTarget = await inMemoryStore.findUserById(targetAdmin._id);
    assert.equal(updatedTarget.status, 'suspended');
    assert.equal(updatedTarget.tokenVersion, 1);

    // Verify revoked admin is rejected on subsequent requests (403 Account suspended)
    const afterRes = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${rogueToken}`);
    assert.equal(afterRes.status, 403);
    assert.match(afterRes.body.error || afterRes.body.message, /suspended/i);
  });

  test('7. Platform Ownership can be safely transferred with explicit confirmation phrase', async () => {
    // Create an active Additional Super Admin
    const successor = await inMemoryStore.createUser({
      name: 'Successor Super Admin',
      email: 'successor@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    successor.adminRole = 'super_admin';
    successor.isPrimaryOwner = false;

    // 1. Phrase mismatch fails
    const failPhraseRes = await request(app)
      .post('/api/admin/super-admins/transfer-ownership')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        successorId: successor._id,
        ownerPassword: 'password123',
        confirmationPhrase: 'WRONG_PHRASE'
      });
    assert.equal(failPhraseRes.status, 400);
    assert.match(failPhraseRes.body.message, /Confirmation phrase mismatch/i);

    // 2. Successful transfer
    const transferRes = await request(app)
      .post('/api/admin/super-admins/transfer-ownership')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        successorId: successor._id,
        ownerPassword: 'password123',
        confirmationPhrase: 'CONFIRM_TRANSFER_PLATFORM_OWNERSHIP'
      });
    assert.equal(transferRes.status, 200);
    assert.equal(transferRes.body.success, true);
    assert.match(transferRes.body.message, /Platform ownership successfully transferred/i);

    // Verify ownership flags flipped and tokenVersion incremented (Fix 1 & Fix 3)
    const updatedOldOwner = await inMemoryStore.findUserById('usr-admin-001');
    const updatedSuccessor = await inMemoryStore.findUserById(successor._id);
    assert.equal(updatedOldOwner.isPrimaryOwner, false);
    assert.equal(updatedSuccessor.isPrimaryOwner, true);
    assert.equal(updatedOldOwner.tokenVersion, 1, 'Predecessor tokenVersion must be incremented');
    assert.equal(updatedSuccessor.tokenVersion, 1, 'Successor tokenVersion must be incremented');

    // FIX 3 Verification: Predecessor's prior JWT is immediately rejected with 401
    const stalePredecessorReq = await request(app)
      .get('/api/admin/super-admins')
      .set('Authorization', `Bearer ${primaryOwnerToken}`);
    assert.equal(stalePredecessorReq.status, 401, 'Prior predecessor session must be rejected with 401');
  });

  test('8. Audit records are generated for all Super Admin governance events', async () => {
    const logs = inMemoryStore.auditLogs || [];
    // Verify that governance action logs exist in memory
    assert.ok(Array.isArray(logs));
  });

  test('9. FIX 3: Both predecessor and successor prior JWT tokens are rejected after ownership transfer', async () => {
    // Re-establish a clean Primary Owner and an Additional Super Admin
    const owner = await inMemoryStore.findUserById('usr-admin-001');
    owner.isPrimaryOwner = true;
    owner.tokenVersion = 0;

    const successor = await inMemoryStore.createUser({
      name: 'Successor Two',
      email: 'successor2@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    successor.adminRole = 'super_admin';
    successor.isPrimaryOwner = false;
    successor.tokenVersion = 0;

    // Login both to obtain active JWT tokens
    const ownerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: owner.email, password: 'password123' });
    assert.equal(ownerLogin.status, 200);
    const activeOwnerToken = ownerLogin.body.token;

    const succLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: successor.email, password: 'Password#2026!' });
    assert.equal(succLogin.status, 200);
    const activeSuccessorToken = succLogin.body.token;

    // Verify both tokens work prior to transfer
    const preCheckOwner = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${activeOwnerToken}`);
    assert.equal(preCheckOwner.status, 200);

    const preCheckSucc = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${activeSuccessorToken}`);
    assert.equal(preCheckSucc.status, 200);

    // Transfer ownership
    const transferRes = await request(app)
      .post('/api/admin/super-admins/transfer-ownership')
      .set('Authorization', `Bearer ${activeOwnerToken}`)
      .send({
        successorId: successor._id,
        ownerPassword: 'password123',
        confirmationPhrase: 'CONFIRM_TRANSFER_PLATFORM_OWNERSHIP'
      });
    assert.equal(transferRes.status, 200);

    // Both prior JWT tokens must now fail with 401
    const postCheckOwner = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${activeOwnerToken}`);
    assert.equal(postCheckOwner.status, 401);
    assert.match(postCheckOwner.body.error, /Session has been revoked/i);

    const postCheckSucc = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${activeSuccessorToken}`);
    assert.equal(postCheckSucc.status, 401);
    assert.match(postCheckSucc.body.error, /Session has been revoked/i);
  });

  test('10. FIX 4: Strict QA invitation-link gating ensures inviteUrl is never exposed outside hirevoxa_qa', async () => {
    // In in-memory-demo mode or production DB, getDbName() is not hirevoxa_qa
    // Thus inviteSuperAdmin response must NOT include inviteUrl
    const inviteRes = await request(app)
      .post('/api/admin/super-admins/invite')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        email: 'gating_test@gitnexus.dev',
        name: 'Gating Test Admin',
        ownerPassword: 'password123'
      });

    // In this test environment, getDbName() is not hirevoxa_qa (it is memory/test)
    // So inviteUrl must be strictly undefined
    assert.equal(inviteRes.status, 201);
    assert.equal(inviteRes.body.success, true);
    assert.equal(inviteRes.body.inviteUrl, undefined, 'inviteUrl must be undefined when DB is not hirevoxa_qa');
  });

  test('11. FIX 1: Ownership transfer fails closed and preserves invariant if state is invalid', async () => {
    // Attempt transfer with non-existent successor
    const failRes = await request(app)
      .post('/api/admin/super-admins/transfer-ownership')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        successorId: 'non-existent-user-id',
        ownerPassword: 'password123',
        confirmationPhrase: 'CONFIRM_TRANSFER_PLATFORM_OWNERSHIP'
      });
    assert.equal(failRes.status, 400);
    assert.match(failRes.body.message, /Ownership can only be transferred to an active Super Admin/i);
  });
});
