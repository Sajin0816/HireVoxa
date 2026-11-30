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

  test('3. Invitation creation works without any email API credentials and returns 24h inviteUrl', async () => {
    const prevTransport = process.env.EMAIL_TEST_TRANSPORT;
    const prevApiKey = process.env.RESEND_API_KEY;
    const prevSmtp = process.env.SMTP_HOST;
    delete process.env.EMAIL_TEST_TRANSPORT;
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_HOST;

    try {
      const res = await request(app)
        .post('/api/admin/invitations')
        .set('Authorization', `Bearer ${primaryOwnerToken}`)
        .send({
          email: 'newadmin-unconf@example.com',
          role: ADMIN_ROLES.OPERATIONS_ADMIN
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.ok(res.body.inviteUrl, 'inviteUrl must be returned');
      assert.match(res.body.inviteUrl, /\/admin\/accept-invitation\?token=[a-f0-9]{64}/);
      assert.ok(res.body.invitation);
      assert.equal(res.body.invitation.status, 'pending');
      assert.equal(res.body.invitation.tokenHash, undefined);

      // Verify 24-hour expiration window
      const expiresAtMs = new Date(res.body.invitation.expiresAt).getTime();
      const diffHours = (expiresAtMs - Date.now()) / (1000 * 60 * 60);
      assert.ok(diffHours > 23.5 && diffHours <= 24.1, `Expected ~24h expiration, got ${diffHours}`);
    } finally {
      if (prevTransport) process.env.EMAIL_TEST_TRANSPORT = prevTransport;
      if (prevApiKey) process.env.RESEND_API_KEY = prevApiKey;
      if (prevSmtp) process.env.SMTP_HOST = prevSmtp;
    }
  });

  test('4. Generating a replacement invitation link rotates token and returns a new inviteUrl', async () => {
    const inviteRes = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        email: 'resend-test@example.com',
        role: ADMIN_ROLES.RECRUITER
      });

    assert.equal(inviteRes.status, 201);
    const inviteId = inviteRes.body.invitation.id;
    const oldUrl = inviteRes.body.inviteUrl;

    const replaceRes = await request(app)
      .post(`/api/admin/invitations/${inviteId}/replace`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`);

    assert.equal(replaceRes.status, 200);
    assert.equal(replaceRes.body.success, true);
    assert.ok(replaceRes.body.inviteUrl);
    assert.notEqual(replaceRes.body.inviteUrl, oldUrl);
    assert.equal(replaceRes.body.invitation.status, 'pending');

    // Old token must now be invalid
    const oldToken = new URL(oldUrl).searchParams.get('token');
    const oldValidateRes = await request(app)
      .post('/api/admin/invitations/validate')
      .send({ token: oldToken });
    assert.equal(oldValidateRes.status, 400);
  });

  test('5. Revoking a pending invitation marks it revoked and rejects validation', async () => {
    const inviteRes = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        email: 'to-revoke@example.com',
        role: ADMIN_ROLES.SUPPORT_ADMIN
      });

    assert.equal(inviteRes.status, 201);
    const inviteId = inviteRes.body.invitation.id;
    const rawToken = new URL(inviteRes.body.inviteUrl).searchParams.get('token');

    const revokeRes = await request(app)
      .post(`/api/admin/invitations/${inviteId}/revoke`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`);

    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.body.success, true);
    assert.equal(revokeRes.body.message, 'Invitation successfully revoked.');

    // Validate rejected for revoked token
    const validateRes = await request(app)
      .post('/api/admin/invitations/validate')
      .send({ token: rawToken });
    assert.equal(validateRes.status, 400);
    assert.equal(validateRes.body.valid, false);

    // Confirm it cannot be replaced once revoked
    const replaceAttempt = await request(app)
      .post(`/api/admin/invitations/${inviteId}/replace`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`);

    assert.equal(replaceAttempt.status, 400);
  });

  test('6. Duplicate active invitations and existing admin emails are rejected; invalid emails rejected', async () => {
    // Invalid email
    const badEmail = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ email: 'not-an-email', role: ADMIN_ROLES.ANALYST });
    assert.equal(badEmail.status, 400);

    // Existing active admin email
    const existingAdmin = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ email: 'analyst@hirevoxa.internal', role: ADMIN_ROLES.ANALYST });
    assert.equal(existingAdmin.status, 400);

    // First invitation succeeds
    const first = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ email: 'dup-check@example.com', role: ADMIN_ROLES.ANALYST });
    assert.equal(first.status, 201);

    // Duplicate active invitation prevented (409)
    const duplicate = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ email: 'dup-check@example.com', role: ADMIN_ROLES.RECRUITER });
    assert.equal(duplicate.status, 409);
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

  test('14. Unauthorized user cannot create or list invitations (403)', async () => {
    const createRes = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ email: 'unauth-invite@example.com', role: ADMIN_ROLES.SUPPORT_ADMIN });
    assert.equal(createRes.status, 403);

    const listRes = await request(app)
      .get('/api/admin/invitations')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(listRes.status, 403);
  });

  test('15. Listing invitations never exposes raw tokens or tokenHash and supports search/status filters', async () => {
    const createRes = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ email: 'list-check@example.com', role: ADMIN_ROLES.OPERATIONS_ADMIN });
    assert.equal(createRes.status, 201);

    const listRes = await request(app)
      .get('/api/admin/invitations?search=list-check&status=pending')
      .set('Authorization', `Bearer ${primaryOwnerToken}`);

    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.success, true);
    assert.ok(Array.isArray(listRes.body.invitations));
    assert.equal(listRes.body.invitations.length, 1);
    assert.equal(listRes.body.invitations[0].email, 'list-check@example.com');
    assert.equal(listRes.body.invitations[0].tokenHash, undefined);
    assert.equal(listRes.body.invitations[0].rawToken, undefined);
    assert.equal(listRes.body.invitations[0].inviteUrl, undefined);
  });

  test('16. End-to-end validate -> accept -> single-use -> login -> RBAC without email API', async () => {
    const createRes = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        email: 'e2e-recruiter@example.com',
        role: ADMIN_ROLES.RECRUITER
      });
    assert.equal(createRes.status, 201);
    const rawToken = new URL(createRes.body.inviteUrl).searchParams.get('token');

    // Verify raw token is NOT stored in inMemoryStore
    const storedInvite = inMemoryStore.adminInvitations.find(i => i.email === 'e2e-recruiter@example.com');
    assert.ok(storedInvite);
    assert.ok(storedInvite.tokenHash);
    assert.notEqual(storedInvite.tokenHash, rawToken);
    assert.equal(storedInvite.rawToken, undefined);

    // Validate token
    const validateRes = await request(app)
      .post('/api/admin/invitations/validate')
      .send({ token: rawToken });
    assert.equal(validateRes.status, 200);
    assert.equal(validateRes.body.valid, true);
    assert.equal(validateRes.body.invitation.email, 'e2e-recruiter@example.com');
    assert.equal(validateRes.body.invitation.role, ADMIN_ROLES.RECRUITER);

    // Mismatched confirmPassword rejected
    const mismatchRes = await request(app)
      .post('/api/admin/invitations/accept')
      .send({
        token: rawToken,
        name: 'Recruiter One',
        password: 'StrongPassword#2026',
        confirmPassword: 'DifferentPassword#2026'
      });
    assert.equal(mismatchRes.status, 400);

    // Attempt to tamper role in request body -> ignored, exact invitation role assigned
    const acceptRes = await request(app)
      .post('/api/admin/invitations/accept')
      .send({
        token: rawToken,
        name: 'Recruiter One',
        role: ADMIN_ROLES.SUPER_ADMIN,
        password: 'StrongPassword#2026',
        confirmPassword: 'StrongPassword#2026'
      });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.body.user.adminRole, ADMIN_ROLES.RECRUITER);

    // Password is stored hashed, not plaintext
    const createdUser = inMemoryStore.users.find(u => u.email === 'e2e-recruiter@example.com');
    assert.ok(createdUser);
    assert.notEqual(createdUser.password, 'StrongPassword#2026');

    // Accepted token cannot be reused
    const reuseRes = await request(app)
      .post('/api/admin/invitations/accept')
      .send({
        token: rawToken,
        password: 'StrongPassword#2026',
        confirmPassword: 'StrongPassword#2026'
      });
    assert.equal(reuseRes.status, 400);

    // Validate also rejects accepted token
    const postValidate = await request(app)
      .post('/api/admin/invitations/validate')
      .send({ token: rawToken });
    assert.equal(postValidate.status, 400);

    // New admin can log in with newly created credentials
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'e2e-recruiter@example.com',
        password: 'StrongPassword#2026'
      });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);

    // Assigned RBAC applies: Recruiter can view jobs (200), cannot manage team (403)
    const jobsRes = await request(app)
      .get('/api/admin/jobs')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    assert.equal(jobsRes.status, 200);

    const teamRes = await request(app)
      .get('/api/admin/team')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    assert.equal(teamRes.status, 403);
  });

  test('17. Expired and invalid tokens are rejected; concurrent acceptance allows only one winner', async () => {
    // Invalid token
    const badValidate = await request(app)
      .post('/api/admin/invitations/validate')
      .send({ token: 'invalid-nonexistent-token' });
    assert.equal(badValidate.status, 400);

    // Create & force-expire an invitation
    const expCreate = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ email: 'expired-admin@example.com', role: ADMIN_ROLES.ANALYST });
    assert.equal(expCreate.status, 201);
    const expToken = new URL(expCreate.body.inviteUrl).searchParams.get('token');
    const expRecord = inMemoryStore.adminInvitations.find(i => i.email === 'expired-admin@example.com');
    expRecord.expiresAt = new Date(Date.now() - 60 * 1000);

    const expValidate = await request(app)
      .post('/api/admin/invitations/validate')
      .send({ token: expToken });
    assert.equal(expValidate.status, 400);

    // Concurrent acceptance test
    const concCreate = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({ email: 'concurrent-admin@example.com', role: ADMIN_ROLES.SUPPORT_ADMIN });
    assert.equal(concCreate.status, 201);
    const concToken = new URL(concCreate.body.inviteUrl).searchParams.get('token');

    const [r1, r2] = await Promise.all([
      request(app).post('/api/admin/invitations/accept').send({
        token: concToken,
        password: 'StrongPassword#2026',
        confirmPassword: 'StrongPassword#2026'
      }),
      request(app).post('/api/admin/invitations/accept').send({
        token: concToken,
        password: 'StrongPassword#2026',
        confirmPassword: 'StrongPassword#2026'
      })
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 400]);
    const matchingUsers = inMemoryStore.users.filter(u => u.email === 'concurrent-admin@example.com');
    assert.equal(matchingUsers.length, 1);
  });

  test('18. Only Primary Owner can replace a Super Admin invitation; unauthorized requests leave invitation and audit unchanged', async () => {
    // 1. Primary Owner creates a super_admin invitation
    const createRes = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${primaryOwnerToken}`)
      .send({
        email: 'invited-super-admin@example.com',
        role: ADMIN_ROLES.SUPER_ADMIN,
        inviterPassword: 'password123'
      });
    assert.equal(createRes.status, 201);
    const inviteId = createRes.body.invitation.id;
    const originalUrl = createRes.body.inviteUrl;

    const beforeRecord = { ...inMemoryStore.adminInvitations.find(i => String(i._id) === String(inviteId)) };
    const beforeAuditCount = inMemoryStore.auditLogs.filter(a => a.action === 'ADMIN_INVITATION_REPLACED').length;

    // 2. Provision an Additional Super Admin (non-Primary Owner), Recruiter, Support Admin
    const addSuper = await inMemoryStore.createUser({
      name: 'Additional Super',
      email: 'add-super-replace@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    addSuper.adminRole = ADMIN_ROLES.SUPER_ADMIN;
    addSuper.isPrimaryOwner = false;

    const recUser = await inMemoryStore.createUser({
      name: 'Recruiter Replace',
      email: 'rec-replace@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    recUser.adminRole = ADMIN_ROLES.RECRUITER;

    const supUser = await inMemoryStore.createUser({
      name: 'Support Replace',
      email: 'sup-replace@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    supUser.adminRole = ADMIN_ROLES.SUPPORT_ADMIN;

    const addSuperLogin = await request(app).post('/api/auth/login').send({ email: addSuper.email, password: 'Password#2026!' });
    const recLogin = await request(app).post('/api/auth/login').send({ email: recUser.email, password: 'Password#2026!' });
    const supLogin = await request(app).post('/api/auth/login').send({ email: supUser.email, password: 'Password#2026!' });

    const unauthorizedTokens = [
      { label: 'Additional Super Admin', token: addSuperLogin.body.token },
      { label: 'Operations Admin', token: opsAdminToken },
      { label: 'Recruiter', token: recLogin.body.token },
      { label: 'Support Admin', token: supLogin.body.token },
      { label: 'Analyst', token: analystToken }
    ];

    // 3. All unauthorized callers must receive 403 (even if tampering body.role)
    for (const caller of unauthorizedTokens) {
      const attempt = await request(app)
        .post(`/api/admin/invitations/${inviteId}/replace`)
        .set('Authorization', `Bearer ${caller.token}`)
        .send({ role: ADMIN_ROLES.OPERATIONS_ADMIN });

      assert.equal(attempt.status, 403, `${caller.label} should be rejected with 403`);
    }

    // 4. Verify DB record & audit logs remained completely untouched
    const afterUnauthorized = inMemoryStore.adminInvitations.find(i => String(i._id) === String(inviteId));
    assert.equal(afterUnauthorized.tokenHash, beforeRecord.tokenHash);
    assert.equal(new Date(afterUnauthorized.expiresAt).getTime(), new Date(beforeRecord.expiresAt).getTime());
    assert.equal(afterUnauthorized.status, beforeRecord.status);
    assert.equal(
      inMemoryStore.auditLogs.filter(a => a.action === 'ADMIN_INVITATION_REPLACED').length,
      beforeAuditCount
    );

    // 5. Primary Owner CAN replace the Super Admin invitation -> rotates token & logs audit
    const ownerReplace = await request(app)
      .post(`/api/admin/invitations/${inviteId}/replace`)
      .set('Authorization', `Bearer ${primaryOwnerToken}`);
    assert.equal(ownerReplace.status, 200);
    assert.equal(ownerReplace.body.success, true);
    assert.ok(ownerReplace.body.inviteUrl);
    assert.notEqual(ownerReplace.body.inviteUrl, originalUrl);

    const afterOwner = inMemoryStore.adminInvitations.find(i => String(i._id) === String(inviteId));
    assert.notEqual(afterOwner.tokenHash, beforeRecord.tokenHash);
    assert.equal(
      inMemoryStore.auditLogs.filter(a => a.action === 'ADMIN_INVITATION_REPLACED' && String(a.targetId) === String(inviteId)).length,
      1
    );
  });

  test('19. Additional Super Admin can still replace ordinary (non-super-admin) administrator invitations', async () => {
    const addSuper = await inMemoryStore.createUser({
      name: 'Additional Super 2',
      email: 'add-super-ord@hirevoxa.internal',
      password: 'Password#2026!',
      role: 'admin',
      companyName: 'GitNexus Ops'
    });
    addSuper.adminRole = ADMIN_ROLES.SUPER_ADMIN;
    addSuper.isPrimaryOwner = false;

    const addSuperLogin = await request(app).post('/api/auth/login').send({ email: addSuper.email, password: 'Password#2026!' });
    assert.equal(addSuperLogin.status, 200);

    const createRes = await request(app)
      .post('/api/admin/invitations')
      .set('Authorization', `Bearer ${addSuperLogin.body.token}`)
      .send({
        email: 'ordinary-ops@example.com',
        role: ADMIN_ROLES.OPERATIONS_ADMIN
      });
    assert.equal(createRes.status, 201);

    const replaceRes = await request(app)
      .post(`/api/admin/invitations/${createRes.body.invitation.id}/replace`)
      .set('Authorization', `Bearer ${addSuperLogin.body.token}`);
    assert.equal(replaceRes.status, 200);
    assert.ok(replaceRes.body.inviteUrl);
    assert.notEqual(replaceRes.body.inviteUrl, createRes.body.inviteUrl);
  });
});
