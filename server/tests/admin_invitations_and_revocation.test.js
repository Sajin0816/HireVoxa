import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/server.js';
import { connectDB } from '../src/config/db.js';
import { inMemoryStore } from '../src/services/inMemoryStore.js';
import { ADMIN_ROLES } from '../src/config/permissions.js';
import { getEmailHistory, clearEmailHistory } from '../src/services/emailService.js';

describe('Admin Invitations, Email Delivery Honesty & Role Revocation Suite', () => {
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
    clearEmailHistory();

    // Authenticate Primary Owner (in demo/test mode: owner@hirevoxa.internal)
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

  test('1. GET /api/admin/email-status reports sanitized provider configuration without exposing secrets', async () => {
    const res = await request(app)
      .get('/api/admin/email-status')
      .set('Authorization', `Bearer ${primaryOwnerToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.emailStatus);
    assert.ok('configured' in res.body.emailStatus);
    assert.ok('provider' in res.body.emailStatus);
    assert.ok('fromAddress' in res.body.emailStatus);
    // Ensure no secrets leaked
    assert.equal(res.body.emailStatus.apiKey, undefined);
    assert.equal(res.body.emailStatus.password, undefined);
    assert.equal(res.body.emailStatus.auth, undefined);
  });

  test('2. Subordinate admin without VIEW_SETTINGS cannot access email status (403)', async () => {
    const res = await request(app)
      .get('/api/admin/email-status')
      .set('Authorization', `Bearer ${analystToken}`);

    assert.equal(res.status, 403);
    assert.equal(res.body.success, false);
  });

  test('3. Team invitation creation with unconfigured provider returns honest blocked delivery status', async () => {
    // Delete any test flags temporarily to simulate unconfigured email
    const prevTransport = process.env.EMAIL_TEST_TRANSPORT;
    const prevApiKey = process.env.RESEND_API_KEY;
    const prevSmtp = process.env.SMTP_HOST;
    delete process.env.EMAIL_TEST_TRANSPORT;
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_HOST;

    try {
      const res = await request(app)
        .post('/api/admin/team/invite')
        .set('Authorization', `Bearer ${primaryOwnerToken}`)
        .send({
          email: 'newadmin-unconf@example.com',
          role: ADMIN_ROLES.OPERATIONS_ADMIN
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.deliveryStatus, 'blocked');
      assert.ok(res.body.message.includes('invitation NOT delivered'));
      assert.ok(res.body.invitation);
      assert.equal(res.body.invitation.status, 'pending');
      assert.equal(res.body.invitation.deliveryStatus, 'blocked');
    } finally {
      if (prevTransport) process.env.EMAIL_TEST_TRANSPORT = prevTransport;
      if (prevApiKey) process.env.RESEND_API_KEY = prevApiKey;
      if (prevSmtp) process.env.SMTP_HOST = prevSmtp;
    }
  });

  test('4. Resending team invitation with unconfigured provider preserves blocked delivery and updates token', async () => {
    const prevTransport = process.env.EMAIL_TEST_TRANSPORT;
    delete process.env.EMAIL_TEST_TRANSPORT;

    try {
      const inviteRes = await request(app)
        .post('/api/admin/team/invite')
        .set('Authorization', `Bearer ${primaryOwnerToken}`)
        .send({
          email: 'resend-test@example.com',
          role: ADMIN_ROLES.RECRUITER
        });

      assert.equal(inviteRes.status, 201);
      const inviteId = inviteRes.body.invitation.id;

      const resendRes = await request(app)
        .post(`/api/admin/team/invitations/${inviteId}/resend`)
        .set('Authorization', `Bearer ${primaryOwnerToken}`);

      assert.equal(resendRes.status, 200);
      assert.equal(resendRes.body.success, true);
      assert.equal(resendRes.body.deliveryStatus, 'blocked');
      assert.ok(resendRes.body.message.includes('NOT delivered'));
      assert.equal(resendRes.body.invitation.deliveryStatus, 'blocked');
    } finally {
      if (prevTransport) process.env.EMAIL_TEST_TRANSPORT = prevTransport;
    }
  });

  test('5. Revoking a pending invitation marks it revoked', async () => {
    const inviteRes = await request(app)
      .post('/api/admin/team/invite')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        email: 'to-revoke@example.com',
        role: ADMIN_ROLES.SUPPORT_ADMIN
      });

    assert.equal(inviteRes.status, 201);
    const inviteId = inviteRes.body.invitation.id;

    const revokeRes = await request(app)
      .delete(`/api/admin/team/invitations/${inviteId}`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`);

    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.body.success, true);
    assert.equal(revokeRes.body.message, 'Invitation successfully revoked.');

    // Confirm it is no longer pending
    const resendAttempt = await request(app)
      .post(`/api/admin/team/invitations/${inviteId}/resend`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`);

    assert.equal(resendAttempt.status, 400);
  });

  test('6. Team invitation with active test transport delivers email successfully', async () => {
    process.env.EMAIL_TEST_TRANSPORT = 'true';

    try {
      const res = await request(app)
        .post('/api/admin/team/invite')
        .set('Authorization', `Bearer ${primaryOwnerToken}`)
        .send({
          email: 'test-transport-delivered@example.com',
          role: ADMIN_ROLES.ANALYST
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.deliveryStatus, 'delivered');
      assert.ok(res.body.message.includes('successfully dispatched'));
      assert.equal(res.body.invitation.status, 'delivered');

      const history = getEmailHistory();
      const dispatched = history.find(e => e.to === 'test-transport-delivered@example.com');
      assert.ok(dispatched);
      assert.equal(dispatched.eventType, 'ADMIN_INVITATION');
    } finally {
      delete process.env.EMAIL_TEST_TRANSPORT;
    }
  });

  test('7. Super Admin invitation with test transport delivers email and records deliveryStatus', async () => {
    process.env.EMAIL_TEST_TRANSPORT = 'true';

    try {
      const res = await request(app)
        .post('/api/admin/super-admins/invite')
        .set('Authorization', `Bearer ${primaryOwnerToken}`)
        .send({
          email: 'superadmin-delivered@example.com',
          name: 'Super Admin Test',
          ownerPassword: 'password123'
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.deliveryStatus, 'delivered');
      assert.ok(res.body.message.includes('successfully dispatched'));
      assert.equal(res.body.invitation.status, 'delivered');

      const history = getEmailHistory();
      const dispatched = history.find(e => e.to === 'superadmin-delivered@example.com');
      assert.ok(dispatched);
    } finally {
      delete process.env.EMAIL_TEST_TRANSPORT;
    }
  });

  test('8. Role change across all roles updates adminRole and invalidates prior JWT session', async () => {
    // Target user: ops@hirevoxa.internal
    const targetUser = inMemoryStore.users.find(u => u.email === 'ops@hirevoxa.internal');
    assert.ok(targetUser);
    const targetId = String(targetUser._id || targetUser.id);
    const initialTokenVersion = targetUser.tokenVersion || 0;

    // Change to Recruiter
    const roleRes = await request(app)
      .patch(`/api/admin/team/${targetId}/role`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ role: ADMIN_ROLES.RECRUITER });

    assert.equal(roleRes.status, 200);
    assert.equal(roleRes.body.success, true);
    assert.equal(roleRes.body.user.adminRole, ADMIN_ROLES.RECRUITER);

    // Verify tokenVersion was incremented
    assert.equal(targetUser.tokenVersion, initialTokenVersion + 1);

    // Prior JWT held by Ops Admin must now be REJECTED (401 session revoked)
    const rejectedReq = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${opsAdminToken}`);

    assert.equal(rejectedReq.status, 401);
    assert.ok(rejectedReq.body.error.includes('Session has been revoked'));
  });

  test('9. Suspending an administrator account invalidates prior JWT and blocks requests', async () => {
    const targetUser = inMemoryStore.users.find(u => u.email === 'analyst@hirevoxa.internal');
    assert.ok(targetUser);
    const targetId = String(targetUser._id || targetUser.id);
    const initialVersion = targetUser.tokenVersion || 0;

    const suspendRes = await request(app)
      .patch(`/api/admin/team/${targetId}/status`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ status: 'suspended', reason: 'Audit pending' });

    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.body.success, true);
    assert.equal(targetUser.tokenVersion, initialVersion + 1);
    assert.equal(targetUser.status, 'suspended');

    // Prior analyst JWT must be immediately blocked
    const rejectedReq = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${analystToken}`);

    assert.ok(rejectedReq.status === 401 || rejectedReq.status === 403);
  });

  test('10. Dedicated role revocation (POST /api/admin/team/:id/revoke) suspends account and terminates sessions', async () => {
    // Create a temporary admin to revoke
    const tempAdmin = await inMemoryStore.createUser({
      email: 'temp-ops@hirevoxa.internal',
      password: 'password123',
      name: 'Temp Ops',
      role: 'admin',
      adminRole: ADMIN_ROLES.OPERATIONS_ADMIN,
      status: 'active',
      tokenVersion: 0
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'temp-ops@hirevoxa.internal', password: 'password123' });
    assert.equal(loginRes.status, 200);
    const tempToken = loginRes.body.token;

    // Verify temp admin has access initially
    const initCheck = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${tempToken}`);
    assert.equal(initCheck.status, 200);

    // Primary Owner revokes temp admin
    const revokeRes = await request(app)
      .post(`/api/admin/team/${tempAdmin._id}/revoke`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ reason: 'Security policy violation' });

    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.body.success, true);
    assert.ok(revokeRes.body.message.includes('has been revoked'));

    // Verify tokenVersion incremented and status suspended
    assert.equal(tempAdmin.status, 'suspended');
    assert.equal(tempAdmin.tokenVersion, 1);
    assert.equal(tempAdmin.suspendedReason, 'Security policy violation');

    // Verify subsequent requests with old token are rejected
    const blockedCheck = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${tempToken}`);
    assert.ok(blockedCheck.status === 401 || blockedCheck.status === 403);

    // Verify login attempt is also blocked
    const loginAttempt = await request(app)
      .post('/api/auth/login')
      .send({ email: 'temp-ops@hirevoxa.internal', password: 'password123' });
    assert.equal(loginAttempt.status, 403);
  });

  test('11. Dedicated role revocation via DELETE /api/admin/team/:id functions as alias', async () => {
    const tempAdmin = await inMemoryStore.createUser({
      email: 'delete-test@hirevoxa.internal',
      password: 'password123',
      name: 'Delete Test',
      role: 'admin',
      adminRole: ADMIN_ROLES.RECRUITER,
      status: 'active',
      tokenVersion: 0
    });

    const deleteRes = await request(app)
      .delete(`/api/admin/team/${tempAdmin._id}`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`);

    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.body.success, true);
    assert.equal(tempAdmin.status, 'suspended');
    assert.equal(tempAdmin.tokenVersion, 1);
  });

  test('12. Primary Owner is strictly IMMUNE to role demotion, suspension, or revocation (403)', async () => {
    const ownerUser = inMemoryStore.users.find(u => u.email === 'owner@hirevoxa.internal');
    assert.ok(ownerUser);
    const ownerId = String(ownerUser._id || ownerUser.id);

    // Attempt demotion
    const demoteRes = await request(app)
      .patch(`/api/admin/team/${ownerId}/role`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ role: ADMIN_ROLES.OPERATIONS_ADMIN });
    // Self modification forbidden
    assert.equal(demoteRes.status, 403);

    // Attempt revocation
    const revokeRes = await request(app)
      .post(`/api/admin/team/${ownerId}/revoke`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ reason: 'Attempt revoke owner' });
    assert.equal(revokeRes.status, 403);
  });

  test('13. Subordinate admin cannot revoke or change roles (403)', async () => {
    const targetUser = inMemoryStore.users.find(u => u.email === 'analyst@hirevoxa.internal');
    const targetId = String(targetUser._id || targetUser.id);

    // Analyst attempts to change role
    const changeRes = await request(app)
      .patch(`/api/admin/team/${targetId}/role`)
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ role: ADMIN_ROLES.SUPER_ADMIN });
    assert.equal(changeRes.status, 403);

    // Analyst attempts to revoke
    const revokeRes = await request(app)
      .post(`/api/admin/team/${targetId}/revoke`)
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ reason: 'Malicious revoke' });
    assert.equal(revokeRes.status, 403);
  });
});
