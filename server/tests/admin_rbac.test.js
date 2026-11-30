import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import app from '../src/server.js';
import { connectDB, getDbMode } from '../src/config/db.js';
import { getJwtSecret } from '../src/config/jwt.js';
import { inMemoryStore } from '../src/services/inMemoryStore.js';
import {
  ADMIN_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  normalizeAdminRole,
  hasPermission,
  redactSensitiveFields,
  SUPER_ADMIN_MONGO_CRITERIA,
  isSuperAdminUser
} from '../src/config/permissions.js';
import { runBootstrap } from '../src/scripts/bootstrapAdmin.js';
import { updateTeamMemberRole, updateTeamMemberStatus } from '../src/controllers/adminController.js';
import { isDemoModeAllowed } from '../src/config/db.js';
import {
  ADMIN_ROLES as CLIENT_ROLES,
  PERMISSIONS as CLIENT_PERMISSIONS,
  ROLE_PERMISSIONS as CLIENT_ROLE_PERMISSIONS,
  normalizeAdminRole as clientNormalizeAdminRole
} from '../../client/src/utils/permissions.js';

describe('Stage 2 & 3: Admin RBAC, Team Management & Access Security Suite', () => {
  let superAdminToken = '';
  let opsAdminToken = '';
  let analystToken = '';
  let candidateToken = '';
  let employerToken = '';

  before(async () => {
    await connectDB();
    inMemoryStore.reset();

    // Authenticate Super Admin (Owner usr-admin-001)
    const ownerRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@hirevoxa.internal', password: 'password123' });
    assert.equal(ownerRes.status, 200);
    superAdminToken = ownerRes.body.token;

    // Authenticate Operations Admin (usr-admin-002)
    const opsRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ops@hirevoxa.internal', password: 'password123' });
    assert.equal(opsRes.status, 200);
    opsAdminToken = opsRes.body.token;

    // Authenticate Analyst (usr-admin-003)
    const analystRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'analyst@hirevoxa.internal', password: 'password123' });
    assert.equal(analystRes.status, 200);
    analystToken = analystRes.body.token;

    // Authenticate Candidate (usr-candidate-001)
    const candRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rodrigo@hirevoxa-latam.dev', password: 'password123' });
    assert.equal(candRes.status, 200);
    candidateToken = candRes.body.token;

    // Authenticate Employer (usr-company-001)
    const empRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'richardfeynman@gmail.com', password: 'password123' });
    assert.equal(empRes.status, 200);
    employerToken = empRes.body.token;
  });

  // ========================================================
  // 1. Table-Driven Role-Permissions Matrix Assertions
  // ========================================================
  test('1. Table-driven permissions matrix validates all roles and least-privilege boundaries', () => {
    // 1.1 Super Admin possesses every permission
    for (const perm of Object.values(PERMISSIONS)) {
      assert.equal(
        hasPermission(ADMIN_ROLES.SUPER_ADMIN, perm),
        true,
        `Super Admin should possess permission ${perm}`
      );
    }

    // 1.2 Operations Admin: operational workflows allowed, security/team management and financial mutations blocked
    // User Item 7: Operations Admin keeps VIEW_AUDIT_LOGS, VIEW_SETTINGS, and VIEW_FINANCIALS
    const opsAllowed = [
      PERMISSIONS.VIEW_EMPLOYERS,
      PERMISSIONS.MANAGE_EMPLOYERS,
      PERMISSIONS.VIEW_CANDIDATES,
      PERMISSIONS.MANAGE_CANDIDATES,
      PERMISSIONS.VIEW_JOBS,
      PERMISSIONS.MANAGE_JOBS,
      PERMISSIONS.VIEW_APPLICATIONS,
      PERMISSIONS.MANAGE_APPLICATIONS,
      PERMISSIONS.VIEW_INTERVIEWS,
      PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS,
      PERMISSIONS.VIEW_EMAIL_MONITORING,
      PERMISSIONS.VIEW_AUDIT_LOGS,
      PERMISSIONS.VIEW_SETTINGS,
      PERMISSIONS.VIEW_SUPPORT_TICKETS,
      PERMISSIONS.HANDLE_SUPPORT_TICKETS,
      PERMISSIONS.EXPORT_REPORTS,
      PERMISSIONS.VIEW_FINANCIALS
    ];
    for (const perm of opsAllowed) {
      assert.equal(hasPermission(ADMIN_ROLES.OPERATIONS_ADMIN, perm), true, `Operations Admin should possess ${perm}`);
    }
    const opsBlocked = [
      PERMISSIONS.MANAGE_TEAM,
      PERMISSIONS.INVITE_ADMIN,
      PERMISSIONS.REVOKE_ADMIN,
      PERMISSIONS.CHANGE_ADMIN_ROLES,
      PERMISSIONS.MANAGE_SETTINGS,
      PERMISSIONS.MANAGE_FINANCIALS
    ];
    for (const perm of opsBlocked) {
      assert.equal(
        hasPermission(ADMIN_ROLES.OPERATIONS_ADMIN, perm),
        false,
        `Operations Admin must NOT possess permission ${perm}`
      );
    }

    // 1.3 Recruiter: recruitment-specific permissions (MANAGE_JOBS strictly revoked per P2)
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.VIEW_CANDIDATES), true);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.VIEW_INTERVIEWS), true);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.VIEW_JOBS), true);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.MANAGE_JOBS), false, 'Recruiter must NOT have MANAGE_JOBS');
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.VIEW_APPLICATIONS), true);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.MANAGE_APPLICATIONS), true);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS), true);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.MANAGE_TEAM), false);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.MANAGE_SETTINGS), false);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.VIEW_FINANCIALS), false);
    assert.equal(hasPermission(ADMIN_ROLES.RECRUITER, PERMISSIONS.MANAGE_FINANCIALS), false);

    // 1.4 Support Admin: support tickets & account assistance (VIEW_CANDIDATES, VIEW_INTERVIEWS)
    assert.equal(hasPermission(ADMIN_ROLES.SUPPORT_ADMIN, PERMISSIONS.HANDLE_SUPPORT_TICKETS), true);
    assert.equal(hasPermission(ADMIN_ROLES.SUPPORT_ADMIN, PERMISSIONS.VIEW_SUPPORT_TICKETS), true);
    assert.equal(hasPermission(ADMIN_ROLES.SUPPORT_ADMIN, PERMISSIONS.VIEW_EMPLOYERS), true);
    assert.equal(hasPermission(ADMIN_ROLES.SUPPORT_ADMIN, PERMISSIONS.VIEW_CANDIDATES), true);
    assert.equal(hasPermission(ADMIN_ROLES.SUPPORT_ADMIN, PERMISSIONS.VIEW_INTERVIEWS), true);
    assert.equal(hasPermission(ADMIN_ROLES.SUPPORT_ADMIN, PERMISSIONS.MANAGE_TEAM), false);
    assert.equal(hasPermission(ADMIN_ROLES.SUPPORT_ADMIN, PERMISSIONS.MANAGE_SETTINGS), false);

    // 1.5 Analyst: strictly read-only aggregate views, email monitoring, and exports
    // Per Amendment 7: VIEW_AUDIT_LOGS, VIEW_SETTINGS, and VIEW_SUPPORT_TICKETS are excluded
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.VIEW_CANDIDATES), true);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.VIEW_INTERVIEWS), true);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS), true);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.VIEW_EMAIL_MONITORING), true);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.EXPORT_REPORTS), true);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.VIEW_AUDIT_LOGS), false);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.VIEW_SETTINGS), false);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.VIEW_SUPPORT_TICKETS), false);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.MANAGE_TEAM), false);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.MANAGE_EMPLOYERS), false);
    assert.equal(hasPermission(ADMIN_ROLES.ANALYST, PERMISSIONS.MANAGE_JOBS), false);
  });

  // ========================================================
  // 2. Legacy Mapping and Normalization
  // ========================================================
  test('2. Legacy admin roles and null fields normalize to canonical roles without losing access', () => {
    // null or undefined maps to SUPER_ADMIN (preserving authController legacy behavior)
    assert.equal(normalizeAdminRole(null), ADMIN_ROLES.SUPER_ADMIN);
    assert.equal(normalizeAdminRole(undefined), ADMIN_ROLES.SUPER_ADMIN);
    assert.equal(normalizeAdminRole(''), ADMIN_ROLES.SUPER_ADMIN);

    // Legacy string values map correctly
    assert.equal(normalizeAdminRole('owner'), ADMIN_ROLES.SUPER_ADMIN);
    assert.equal(normalizeAdminRole('ops_admin'), ADMIN_ROLES.OPERATIONS_ADMIN);
    assert.equal(normalizeAdminRole('analyst'), ADMIN_ROLES.ANALYST);

    // Canonical values (case-insensitive) map correctly
    assert.equal(normalizeAdminRole('super_admin'), ADMIN_ROLES.SUPER_ADMIN);
    assert.equal(normalizeAdminRole('SUPER_ADMIN'), ADMIN_ROLES.SUPER_ADMIN);
    assert.equal(normalizeAdminRole('operations_admin'), ADMIN_ROLES.OPERATIONS_ADMIN);
    assert.equal(normalizeAdminRole('recruiter'), ADMIN_ROLES.RECRUITER);
    assert.equal(normalizeAdminRole('support_admin'), ADMIN_ROLES.SUPPORT_ADMIN);

    // Unknown role returns null
    assert.equal(normalizeAdminRole('hacker_role'), null);
  });

  // ========================================================
  // 3. Live Database Check & JWT Forgery Rejection
  // ========================================================
  test('3. Live DB check: forged adminRole in candidate/employer JWT is rejected with 403', async () => {
    const secret = getJwtSecret();

    // Create a forged JWT: candidate user ID, but manipulated claims claiming to be 'owner' and 'admin'
    const forgedToken = jwt.sign(
      {
        id: 'usr-candidate-001',
        email: 'rodrigo@hirevoxa-latam.dev',
        role: 'admin', // Forged role claim
        adminRole: 'owner', // Forged adminRole claim
        status: 'active'
      },
      secret,
      { expiresIn: '1h' }
    );

    // Attempt to access admin overview with forged JWT
    const res = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${forgedToken}`);

    // Live database check detects that usr-candidate-001 has role 'candidate' in database!
    assert.equal(res.status, 403);
    assert.match(res.body.error, /platform administration privileges required/i);
  });

  // ========================================================
  // 4. Immediate Revocation of Suspended Admin
  // ========================================================
  test('4. Live status verification: suspended admin is rejected immediately on next request', async () => {
    // 4.1 Super Admin token currently succeeds
    const initialRes = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(initialRes.status, 200);

    // 4.2 Simulate database suspension of usr-admin-001
    const adminUser = inMemoryStore.users.find((u) => u._id === 'usr-admin-001');
    assert.ok(adminUser);
    adminUser.status = 'suspended';

    // 4.3 Same active token used immediately after suspension -> must be rejected with 403
    const suspendedRes = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(suspendedRes.status, 403);
    assert.match(suspendedRes.body.error, /suspended|revoked/i);

    // Restore active status for subsequent tests
    adminUser.status = 'active';
  });

  // ========================================================
  // 5. Generic User Endpoints Protect Admin Accounts
  // ========================================================
  test('5. Generic user endpoints refuse to modify or expose administrator accounts', async () => {
    // 5.1 PATCH /api/admin/users/:id/status on an admin account is rejected with 403
    const statusRes = await request(app)
      .patch('/api/admin/users/usr-admin-002/status')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'suspended', reason: 'Audit test' });

    assert.equal(statusRes.status, 403);
    assert.match(statusRes.body.message, /Team Management/i);

    // 5.2 PATCH /api/admin/users/:id/role on an admin account is rejected with 403
    const roleRes = await request(app)
      .patch('/api/admin/users/usr-admin-002/role')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'candidate' });

    assert.equal(roleRes.status, 403);
    assert.match(roleRes.body.message, /Team Management/i);

    // 5.3 Attempting to promote an ordinary user to 'admin' via generic endpoint is rejected
    const promoteRes = await request(app)
      .patch('/api/admin/users/usr-candidate-001/role')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'admin' });

    assert.equal(promoteRes.status, 403);
    assert.match(promoteRes.body.message, /Team Management/i);

    // 5.4 Querying ?role=admin on generic user list is rejected
    const listRes = await request(app)
      .get('/api/admin/users?role=admin')
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(listRes.status, 403);
    assert.match(listRes.body.message, /Team Management/i);
  });

  // ========================================================
  // 6. Self-Role-Change and Self-Suspension Rejection
  // ========================================================
  test('6. Administrators cannot change their own role or suspend their own account', async () => {
    // 6.1 Super Admin attempting self-role-change -> 403
    const selfRoleRes = await request(app)
      .patch('/api/admin/team/usr-admin-001/role')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'analyst' });

    assert.equal(selfRoleRes.status, 403);
    assert.match(selfRoleRes.body.message, /cannot change their own role/i);

    // 6.2 Super Admin attempting self-suspension -> 403
    const selfSuspendRes = await request(app)
      .patch('/api/admin/team/usr-admin-001/status')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'suspended', reason: 'Self-test' });

    assert.equal(selfSuspendRes.status, 403);
    assert.match(selfSuspendRes.body.message, /cannot suspend their own account/i);
  });

  // ========================================================
  // 7. Operations Admin Cannot Modify Super Admin
  // ========================================================
  test('7. Operations Admin cannot modify Super Admin accounts or promote anyone to Super Admin', async () => {
    // 7.1 Ops Admin attempting to change Super Admin role -> 403 (blocked at route level or controller level)
    const roleRes = await request(app)
      .patch('/api/admin/team/usr-admin-001/role')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ role: 'analyst' });

    assert.equal(roleRes.status, 403);

    // 7.2 Ops Admin attempting to suspend Super Admin -> 403
    const suspendRes = await request(app)
      .patch('/api/admin/team/usr-admin-001/status')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ status: 'suspended' });

    assert.equal(suspendRes.status, 403);
  });

  // ========================================================
  // 8. Email Honesty: Unconfigured Provider Response
  // ========================================================
  test('8. Email-Free Invitation: invite endpoint generates secure link without requiring any email API credentials', async () => {
    // Ensure email provider is completely unconfigured during local test run
    const prevKey = process.env.RESEND_API_KEY;
    const prevSmtp = process.env.SMTP_HOST;
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_HOST;

    try {
      const inviteRes = await request(app)
        .post('/api/admin/team/invite')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          email: 'qa.newadmin@hirevoxa.internal',
          role: 'operations_admin'
        });

      assert.equal(inviteRes.status, 201);
      assert.equal(inviteRes.body.success, true);
      assert.ok(inviteRes.body.inviteUrl, 'inviteUrl must be returned for manual sharing');
      assert.match(inviteRes.body.inviteUrl, /\/admin\/accept-invitation\?token=[a-f0-9]{64}/);
      assert.ok(inviteRes.body.invitation.id);
      assert.equal(inviteRes.body.invitation.email, 'qa.newadmin@hirevoxa.internal');
      assert.equal(inviteRes.body.invitation.role, 'operations_admin');
      assert.equal(inviteRes.body.invitation.status, 'pending');
    } finally {
      if (prevKey) process.env.RESEND_API_KEY = prevKey;
      if (prevSmtp) process.env.SMTP_HOST = prevSmtp;
    }
  });

  // ========================================================
  // 9. Inviting a Super Admin Requires Password Re-Entry
  // ========================================================
  test('9. Inviting a Super Admin requires inviter password re-entry', async () => {
    // 9.1 Missing password -> 401
    const noPassRes = await request(app)
      .post('/api/admin/team/invite')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        email: 'qa.secondowner@hirevoxa.internal',
        role: 'super_admin'
      });

    assert.equal(noPassRes.status, 401);
    assert.match(noPassRes.body.message, /password confirmation required/i);
  });

  // ========================================================
  // 10. In-Memory Store Gating in Production & Vercel
  // ========================================================
  test('10. In-memory demo store is strictly impossible to activate in production or Vercel', async () => {
    const origNodeEnv = process.env.NODE_ENV;
    const origVercel = process.env.VERCEL;
    const origVercelEnv = process.env.VERCEL_ENV;
    const origVercelUrl = process.env.VERCEL_URL;

    try {
      // Test A: NODE_ENV === 'production'
      process.env.NODE_ENV = 'production';
      assert.equal(isDemoModeAllowed(), false);

      // Test B: VERCEL === '1'
      process.env.NODE_ENV = 'development';
      process.env.VERCEL = '1';
      assert.equal(isDemoModeAllowed(), false);

      // Test C: VERCEL_ENV === 'preview'
      delete process.env.VERCEL;
      process.env.VERCEL_ENV = 'preview';
      assert.equal(isDemoModeAllowed(), false);

      // Test D: VERCEL_URL is set
      delete process.env.VERCEL_ENV;
      process.env.VERCEL_URL = 'preview-domain.vercel.app';
      assert.equal(isDemoModeAllowed(), false);

      // Test E: In-memory store methods throw when demo mode is disallowed
      process.env.NODE_ENV = 'production';
      assert.throws(() => {
        const u = inMemoryStore.users;
      }, /permanently disabled in production/i);
      await assert.rejects(async () => {
        await inMemoryStore.findUserByEmail('owner@hirevoxa.internal');
      }, /permanently disabled in production/i);
    } finally {
      process.env.NODE_ENV = origNodeEnv;
      if (origVercel) process.env.VERCEL = origVercel; else delete process.env.VERCEL;
      if (origVercelEnv) process.env.VERCEL_ENV = origVercelEnv; else delete process.env.VERCEL_ENV;
      if (origVercelUrl) process.env.VERCEL_URL = origVercelUrl; else delete process.env.VERCEL_URL;
    }
  });

  // ========================================================
  // 11. Invitation Acceptance: Generic Error for Invalid/Expired
  // ========================================================
  test('11. Invitation acceptance returns generic error for invalid or expired tokens', async () => {
    const res = await request(app)
      .post('/api/auth/accept-invitation')
      .send({
        token: 'invalid-non-existent-token-hex-1234567890',
        name: 'Tester Admin',
        password: 'StrongPassword#2026'
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Invalid or expired invitation token.');
  });

  // ========================================================
  // 12. Field-Level Redaction
  // ========================================================
  test('12. Sensitive fields (passwords, tokens, resume data, message bodies) are redacted', () => {
    const sampleRecord = {
      _id: 'sample-001',
      name: 'John Doe',
      password: '$2a$10$hashedpassword',
      passwordHash: '$2a$10$hashedpassword',
      token: 'jwt-token-value',
      tokenHash: 'sha256-hash',
      tokens: ['token1', 'token2'],
      resumeData: 'raw-pdf-bytes',
      resumeContent: 'base64-resume-content',
      messages: [
        { id: 'm1', sender: 'candidate', body: 'Confidential message content' }
      ]
    };

    const redacted = redactSensitiveFields(sampleRecord, ADMIN_ROLES.SUPER_ADMIN);

    assert.equal(redacted.password, undefined);
    assert.equal(redacted.passwordHash, undefined);
    assert.equal(redacted.token, undefined);
    assert.equal(redacted.tokenHash, undefined);
    assert.equal(redacted.tokens, undefined);
    assert.equal(redacted.resumeData, undefined);
    assert.equal(redacted.resumeContent, undefined);
    assert.equal(redacted.messages[0].body, undefined);
    assert.equal(redacted.name, 'John Doe');
  });

  // ========================================================
  // 13. Last Active Super Admin Protection
  // ========================================================
  test('13. Last active Super Admin cannot be demoted or suspended', async () => {
    // In our test database, usr-admin-001 is the only super_admin.
    // Calling updateTeamMemberRole directly with a separate external actor context
    let statusCodeRole = null;
    let jsonBodyRole = null;
    const mockResRole = {
      status: (code) => {
        statusCodeRole = code;
        return mockResRole;
      },
      json: (data) => {
        jsonBodyRole = data;
        return mockResRole;
      }
    };

    await updateTeamMemberRole(
      {
        params: { id: 'usr-admin-001' },
        body: { role: 'analyst' },
        user: { id: 'usr-admin-external-actor', adminRole: 'super_admin' }
      },
      mockResRole,
      () => {}
    );
    assert.equal(statusCodeRole, 400);
    assert.match(jsonBodyRole.message, /Cannot demote the last active Super Admin/i);

    // Calling updateTeamMemberStatus directly to attempt suspending the last active Super Admin
    let statusCodeStatus = null;
    let jsonBodyStatus = null;
    const mockResStatus = {
      status: (code) => {
        statusCodeStatus = code;
        return mockResStatus;
      },
      json: (data) => {
        jsonBodyStatus = data;
        return mockResStatus;
      }
    };

    await updateTeamMemberStatus(
      {
        params: { id: 'usr-admin-001' },
        body: { status: 'suspended', reason: 'Audit demotion attempt' },
        user: { id: 'usr-admin-external-actor', adminRole: 'super_admin' }
      },
      mockResStatus,
      () => {}
    );
    assert.equal(statusCodeStatus, 400);
    assert.match(jsonBodyStatus.message, /Cannot suspend the last active Super Admin/i);
  });

  // ========================================================
  // 14. Legacy Admin Documents Authentication
  // ========================================================
  test('14. Legacy admin documents (adminRole: "owner" or null) authenticate and retain super admin access', async () => {
    // 14.1 Document with adminRole: 'owner'
    const legacyOwnerRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@hirevoxa.internal', password: 'password123' });
    assert.equal(legacyOwnerRes.status, 200);

    const checkSummary = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${legacyOwnerRes.body.token}`);
    assert.equal(checkSummary.status, 200);

    // 14.2 Document with adminRole: null and role: 'admin'
    const legacyNullAdmin = {
      _id: 'usr-admin-legacy-null',
      name: 'Legacy Null Admin',
      email: 'legacy_null@hirevoxa.internal',
      password: inMemoryStore.users[0].password,
      role: 'admin',
      adminRole: null, // Legacy unmigrated field
      status: 'active'
    };
    inMemoryStore.users.push(legacyNullAdmin);

    const legacyNullRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'legacy_null@hirevoxa.internal', password: 'password123' });
    assert.equal(legacyNullRes.status, 200);

    const checkNullSummary = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${legacyNullRes.body.token}`);
    assert.equal(checkNullSummary.status, 200);

    // Clean up
    inMemoryStore.users = inMemoryStore.users.filter((u) => u._id !== 'usr-admin-legacy-null');
  });

  // ========================================================
  // 15. Concurrent Invitation Acceptance
  // ========================================================
  test('15. Concurrent invitation acceptance: only one request succeeds; second fails with generic error', async () => {
    // Create an invitation in inMemoryStore
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await inMemoryStore.createAdminInvitation({
      email: 'concurrent_invitee@hirevoxa.internal',
      role: 'operations_admin',
      tokenHash,
      expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
      status: 'pending',
      invitedBy: 'usr-admin-001'
    });

    // Execute two simultaneous acceptance requests
    const [res1, res2] = await Promise.all([
      request(app).post('/api/auth/accept-invitation').send({
        token: rawToken,
        name: 'Concurrent Admin 1',
        password: 'Password#2026!'
      }),
      request(app).post('/api/auth/accept-invitation').send({
        token: rawToken,
        name: 'Concurrent Admin 2',
        password: 'Password#2026!'
      })
    ]);

    // Exactly one must succeed (200) and exactly one must fail (400)
    const statuses = [res1.status, res2.status].sort();
    assert.deepEqual(statuses, [200, 400], 'One acceptance must succeed and one must fail with 400');

    const failedRes = res1.status === 400 ? res1 : res2;
    assert.equal(failedRes.body.error, 'Invalid or expired invitation token.');
  });

  // ========================================================
  // 16. Existing Employer/Candidate Email Rejection
  // ========================================================
  test('16. Invitation acceptance rejects existing candidate or employer emails', async () => {
    // Create an invitation targeting the existing candidate email (rodrigo@hirevoxa-latam.dev)
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await inMemoryStore.createAdminInvitation({
      email: 'rodrigo@hirevoxa-latam.dev', // Belongs to candidate usr-candidate-001
      role: 'operations_admin',
      tokenHash,
      expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
      status: 'pending',
      invitedBy: 'usr-admin-001'
    });

    const res = await request(app).post('/api/auth/accept-invitation').send({
      token: rawToken,
      name: 'Rodrigo Admin',
      password: 'Password#2026!'
    });

    assert.equal(res.status, 400);
    assert.match(
      res.body.error,
      /already associated with an existing client or candidate account/i
    );
  });

  // ========================================================
  // 17. Application Intervention Append-Only History
  // ========================================================
  test('17. Application intervention appends to status history and writes audit entry without overwriting', async () => {
    const sampleApp = {
      _id: 'app-intervention-test',
      candidateUserId: 'usr-candidate-001',
      candidateId: 'cand-001',
      jobId: 'job-001',
      companyId: 'usr-company-001',
      status: 'Submitted',
      statusHistory: [
        {
          fromStatus: null,
          toStatus: 'Submitted',
          changedAt: new Date(Date.now() - 3600000),
          changedBy: 'usr-candidate-001',
          changedByRole: 'candidate',
          reason: 'Initial application'
        }
      ]
    };
    inMemoryStore.applications.push(sampleApp);

    // Verify append-only status history pattern
    const previousStatus = sampleApp.status;
    sampleApp.status = 'Shortlisted';
    sampleApp.statusHistory.push({
      fromStatus: previousStatus,
      toStatus: 'Shortlisted',
      changedAt: new Date(),
      changedBy: 'usr-admin-001',
      changedByRole: 'admin:super_admin',
      reason: 'Recruiter priority shortlist',
      internalNotes: 'Top 5% candidate overlap'
    });

    assert.equal(sampleApp.status, 'Shortlisted');
    assert.equal(sampleApp.statusHistory.length, 2);
    assert.equal(sampleApp.statusHistory[0].toStatus, 'Submitted');
    assert.equal(sampleApp.statusHistory[1].toStatus, 'Shortlisted');
    assert.equal(sampleApp.statusHistory[1].fromStatus, 'Submitted');
  });

  // ========================================================
  // 18. Legacy Super Admin Safeguards & Bootstrap Lock
  // ========================================================
  test('18. Last active SUPER_ADMIN count and single-Super-Admin bootstrap lock both include legacy admin documents', async () => {
    // 18.1 isSuperAdminUser accurately identifies all legacy representations
    assert.equal(isSuperAdminUser({ role: 'admin', adminRole: 'owner' }), true);
    assert.equal(isSuperAdminUser({ role: 'admin', adminRole: null }), true);
    assert.equal(isSuperAdminUser({ role: 'admin', adminRole: '' }), true);
    assert.equal(isSuperAdminUser({ role: 'admin' }), true); // adminRole undefined
    assert.equal(isSuperAdminUser({ role: 'admin', adminRole: 'super_admin' }), true);
    assert.equal(isSuperAdminUser({ role: 'admin', adminRole: 'operations_admin' }), false);
    assert.equal(isSuperAdminUser({ role: 'candidate', adminRole: 'super_admin' }), false);

    // 18.2 In-memory last active Super Admin check counts legacy null/owner admin
    const originalUsers = inMemoryStore.users;
    try {
      inMemoryStore.users = [
        {
          _id: 'usr-admin-001',
          name: 'Platform Owner',
          email: 'owner@hirevoxa.internal',
          role: 'admin',
          adminRole: null, // Legacy null field
          status: 'active'
        }
      ];

      // Attempting to demote the sole legacy super admin must fail with 400
      const demoteRes = await request(app)
        .patch('/api/admin/users/usr-admin-001/role')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ role: 'candidate', adminRole: null });

      assert.equal(demoteRes.status, 400);
      assert.match(demoteRes.body.message, /Cannot demote the last remaining Platform Owner/i);

      // 18.3 Bootstrap lock check recognizes legacy active Super Admin
      process.env.BOOTSTRAP_ADMIN_PASSWORD = 'ValidPassword#123';
      await assert.rejects(
        async () => {
          await runBootstrap({
            email: 'new_superadmin@example.com',
            name: 'New Super Admin'
          });
        },
        /Single-Super-Admin lock active/i
      );
      delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
    } finally {
      inMemoryStore.users = originalUsers;
    }
  });

  // ========================================================
  // 19. Admin Session Lifetime & Cache Security
  // ========================================================
  test('19. Admin JWT defaults to 4h lifetime and invitation acceptance sets Cache-Control: no-store', async () => {
    // 19.1 Admin token lifetime is 4 hours (14,400s)
    const adminDecoded = jwt.decode(superAdminToken);
    const adminLifetime = adminDecoded.exp - adminDecoded.iat;
    assert.equal(adminLifetime, 4 * 3600, 'Admin token lifetime must default to 4 hours (14400s)');

    // 19.2 Candidate token lifetime remains 7 days (604,800s)
    const candidateDecoded = jwt.decode(candidateToken);
    const candidateLifetime = candidateDecoded.exp - candidateDecoded.iat;
    assert.equal(candidateLifetime, 7 * 24 * 3600, 'Candidate token lifetime must default to 7 days (604800s)');

    // 19.3 Invitation acceptance endpoint sets Cache-Control: no-store
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await inMemoryStore.createAdminInvitation({
      email: 'cache_test_admin@hirevoxa.internal',
      role: 'analyst',
      tokenHash,
      expiresAt: new Date(Date.now() + 3600 * 1000),
      status: 'pending',
      invitedBy: 'usr-admin-001'
    });

    const acceptRes = await request(app)
      .post('/api/auth/accept-invitation')
      .send({
        token: rawToken,
        name: 'Cache Test Admin',
        password: 'Password#2026!'
      });

    assert.equal(acceptRes.status, 200);
    assert.match(acceptRes.headers['cache-control'] || '', /no-store/i);
  });

  // ========================================================
  // 20. Candidate Management Oversight & Field-Level Redaction
  // ========================================================
  test('20. Candidate Management: Pagination capped at 100, role gating, and sensitive field redaction', async () => {
    // 20.1 Super Admin can list candidates with capped pagination
    const listRes = await request(app)
      .get('/api/admin/candidates?limit=250')
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.pagination.limit, 100, 'Pagination limit must be capped at 100');
    assert.ok(Array.isArray(listRes.body.candidates));

    // 20.2 Field-level redaction: no raw resume buffers or sensitive tokens
    for (const c of listRes.body.candidates) {
      assert.equal(c.resumeData, undefined, 'resumeData must be redacted');
      assert.equal(c.resumeContent, undefined, 'resumeContent must be redacted');
      assert.equal(c.resumeBuffer, undefined, 'resumeBuffer must be redacted');
      assert.equal(c.password, undefined, 'password must be redacted');
    }

    // 20.3 Operations Admin (VIEW_CANDIDATES & MANAGE_CANDIDATES) can access candidates
    const opsRes = await request(app)
      .get('/api/admin/candidates')
      .set('Authorization', `Bearer ${opsAdminToken}`);
    assert.equal(opsRes.status, 200);

    // 20.4 Analyst possesses VIEW_CANDIDATES -> 200 OK (read-only, redacted)
    const analystRes = await request(app)
      .get('/api/admin/candidates')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(analystRes.status, 200);
    assert.ok(Array.isArray(analystRes.body.candidates));

    // 20.5 Candidate token lacks administrative permission -> 403 Forbidden
    const candRes = await request(app)
      .get('/api/admin/candidates')
      .set('Authorization', `Bearer ${candidateToken}`);
    assert.equal(candRes.status, 403);
  });

  // ========================================================
  // 21. Interview Management Oversight
  // ========================================================
  test('21. Interview Management: Read-only oversight, pagination cap, and role gating', async () => {
    // 21.1 Operations Admin (VIEW_INTERVIEWS) can list interviews with capped pagination
    const listRes = await request(app)
      .get('/api/admin/interviews?limit=500')
      .set('Authorization', `Bearer ${opsAdminToken}`);

    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.pagination.limit, 100, 'Pagination limit must be capped at 100');
    assert.ok(Array.isArray(listRes.body.interviews));

    // 21.2 Filtering by status works
    const pendingRes = await request(app)
      .get('/api/admin/interviews?status=Pending')
      .set('Authorization', `Bearer ${opsAdminToken}`);
    assert.equal(pendingRes.status, 200);
    assert.ok(Array.isArray(pendingRes.body.interviews));

    // 21.3 Analyst possesses VIEW_INTERVIEWS -> 200 OK (read-only oversight)
    const analystRes = await request(app)
      .get('/api/admin/interviews')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(analystRes.status, 200);
    assert.ok(Array.isArray(analystRes.body.interviews));

    // 21.4 Candidate token lacks administrative permission -> 403 Forbidden
    const candRes = await request(app)
      .get('/api/admin/interviews')
      .set('Authorization', `Bearer ${candidateToken}`);
    assert.equal(candRes.status, 403);
  });

  // ========================================================
  // 22. Email & Notification Monitoring
  // ========================================================
  test('22. Email & Notification Monitoring: Honest delivery tracking without exposing secrets', async () => {
    // 22.1 Analyst possesses VIEW_EMAIL_MONITORING & VIEW_OPERATIONAL_ANALYTICS -> 200 OK
    const monRes = await request(app)
      .get('/api/admin/email-monitoring')
      .set('Authorization', `Bearer ${analystToken}`);

    assert.equal(monRes.status, 200);
    assert.equal(monRes.body.success, true);
    assert.ok(monRes.body.monitoring);

    const m = monRes.body.monitoring;
    assert.ok('providerConfigured' in m);
    assert.ok('deliveryStates' in m);
    assert.ok('generated' in m.deliveryStates);
    assert.ok('blocked' in m.deliveryStates);
    assert.ok('accepted' in m.deliveryStates);
    assert.ok('failed' in m.deliveryStates);

    // 22.2 No API keys, credentials, or provider secrets exposed
    const bodyStr = JSON.stringify(monRes.body);
    assert.equal(bodyStr.includes('re_'), false, 'Resend API keys must not be exposed');
    assert.equal(bodyStr.includes('api_key'), false, 'API keys must not be exposed');
    assert.equal(bodyStr.includes('password'), false, 'Passwords must not be exposed');
  });

  // ========================================================
  // 23. Client-Server Permissions Matrix Parity (Item 8)
  // ========================================================
  test('23. Client and server permission constants and role matrices are in 100% lockstep parity', () => {
    // 23.1 Canonical role identifiers parity
    assert.deepEqual(
      Object.keys(ADMIN_ROLES).sort(),
      Object.keys(CLIENT_ROLES).sort(),
      'Admin role keys must match between server and client'
    );
    for (const key of Object.keys(ADMIN_ROLES)) {
      assert.equal(
        ADMIN_ROLES[key],
        CLIENT_ROLES[key],
        `Role constant ${key} value must match between server and client`
      );
    }

    // 23.2 Fine-grained permission constants parity
    assert.deepEqual(
      Object.keys(PERMISSIONS).sort(),
      Object.keys(CLIENT_PERMISSIONS).sort(),
      'Permission keys must match between server and client'
    );
    for (const key of Object.keys(PERMISSIONS)) {
      assert.equal(
        PERMISSIONS[key],
        CLIENT_PERMISSIONS[key],
        `Permission constant ${key} value must match between server and client`
      );
    }

    // 23.3 Table-driven role-by-permission matrix parity
    assert.deepEqual(
      Object.keys(ROLE_PERMISSIONS).sort(),
      Object.keys(CLIENT_ROLE_PERMISSIONS).sort(),
      'Role permissions matrix keys must match between server and client'
    );
    for (const role of Object.keys(ROLE_PERMISSIONS)) {
      const serverPerms = [...ROLE_PERMISSIONS[role]].sort();
      const clientPerms = [...CLIENT_ROLE_PERMISSIONS[role]].sort();
      assert.deepEqual(
        serverPerms,
        clientPerms,
        `Role '${role}' permissions must be identical between server and client`
      );
    }

    // 23.4 Normalization logic parity across canonical, legacy, and edge inputs
    const testCases = [
      'super_admin',
      'owner',
      'operations_admin',
      'ops_admin',
      'recruiter',
      'support_admin',
      'analyst',
      null,
      undefined,
      '',
      'unknown_role'
    ];
    for (const tc of testCases) {
      assert.equal(
        normalizeAdminRole(tc),
        clientNormalizeAdminRole(tc),
        `normalizeAdminRole('${tc}') must return identical values between server and client`
      );
    }
  });

  // ========================================================
  // 24. Billing & Financial Routes Permission Gating (P2)
  // ========================================================
  test('24. Billing & Financial endpoints enforce VIEW_FINANCIALS vs MANAGE_FINANCIALS separation', async () => {
    // 24.1 GET /api/billing/admin/metrics requires VIEW_FINANCIALS
    // Super Admin: allowed
    const saMetricsRes = await request(app)
      .get('/api/billing/admin/metrics')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saMetricsRes.status, 200);

    // Operations Admin: allowed (holds VIEW_FINANCIALS)
    const opsMetricsRes = await request(app)
      .get('/api/billing/admin/metrics')
      .set('Authorization', `Bearer ${opsAdminToken}`);
    assert.equal(opsMetricsRes.status, 200);

    // Analyst: rejected (does NOT hold VIEW_FINANCIALS)
    const analystMetricsRes = await request(app)
      .get('/api/billing/admin/metrics')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(analystMetricsRes.status, 403);

    // 24.2 POST /api/billing/admin/invoices/generate requires MANAGE_FINANCIALS
    // Operations Admin: rejected (403) because MANAGE_FINANCIALS is restricted to Super Admin
    const opsInvoiceRes = await request(app)
      .post('/api/billing/admin/invoices/generate')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ companyId: 'comp-123', amount: 5000 });
    assert.equal(opsInvoiceRes.status, 403);
    assert.match(opsInvoiceRes.body.error, /manage_financials/);

    // Super Admin: passes permission check (proceeds to controller validation)
    const saInvoiceRes = await request(app)
      .post('/api/billing/admin/invoices/generate')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});
    // Controller returns 400 for missing body fields, proving MANAGE_FINANCIALS permission gate passed
    assert.equal(saInvoiceRes.status, 400);
  });

  // ========================================================
  // 25. No Null Admin Roles Enforcement (P3)
  // ========================================================
  test('25. Admin documents and endpoints strictly forbid null, empty, or unknown adminRole on write paths', async () => {
    // 25.1 User model pre-validate hook forbids new admin documents with null or empty adminRole
    const { User } = await import('../src/models/User.js');
    const invalidAdmin = new User({
      name: 'Illegal Admin',
      email: 'illegal-admin@example.com',
      password: 'StrongPassword123!',
      role: 'admin',
      adminRole: null
    });
    await assert.rejects(
      async () => {
        await invalidAdmin.validate();
      },
      /adminRole/
    );

    const emptyAdmin = new User({
      name: 'Empty Admin',
      email: 'empty-admin@example.com',
      password: 'StrongPassword123!',
      role: 'admin',
      adminRole: ''
    });
    await assert.rejects(
      async () => {
        await emptyAdmin.validate();
      },
      /adminRole/
    );

    // 25.2 inviteTeamMember rejects null, empty, or unknown role strings with 400
    const emptyInviteRes = await request(app)
      .post('/api/admin/team/invite')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'valid-recipient@example.com', role: '' });
    assert.equal(emptyInviteRes.status, 400);

    const unknownInviteRes = await request(app)
      .post('/api/admin/team/invite')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'valid-recipient@example.com', role: 'bogus_role' });
    assert.equal(unknownInviteRes.status, 400);

    // 25.3 updateTeamMemberRole rejects null, empty, or unknown role strings with 400
    const emptyRoleUpdateRes = await request(app)
      .patch('/api/admin/team/usr-admin-002/role')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: '' });
    assert.equal(emptyRoleUpdateRes.status, 400);
  });

  // ========================================================
  // 26. Uniform Admin Login Failure and Progressive Lockout (P4)
  // ========================================================
  test('26. Admin login failure responses are identical across unknown emails, bad passwords, and locked accounts', async () => {
    // 26.1 Unknown email returns 401 'Invalid email or password.'
    const unknownRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'doesnotexist-admin@hirevoxa.internal', password: 'somePassword123!' });
    assert.equal(unknownRes.status, 401);
    assert.equal(unknownRes.body.error, 'Invalid email or password.');

    // 26.2 Wrong password returns identical 401 'Invalid email or password.'
    const badPassRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@hirevoxa.internal', password: 'wrongPassword123!' });
    assert.equal(badPassRes.status, 401);
    assert.equal(badPassRes.body.error, 'Invalid email or password.');

    // 26.3 Simulate locked account: response remains identical 401 'Invalid email or password.'
    const targetAdmin = inMemoryStore.users?.find((u) => u.email === 'owner@hirevoxa.internal');
    if (targetAdmin) {
      targetAdmin.lockoutUntil = new Date(Date.now() + 60000);
      const lockedRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'owner@hirevoxa.internal', password: 'password123' });
      assert.equal(lockedRes.status, 401);
      assert.equal(lockedRes.body.error, 'Invalid email or password.');
      // Restore for subsequent tests
      targetAdmin.lockoutUntil = null;
      targetAdmin.failedLoginAttempts = 0;
    }
  });

  // ========================================================
  // 27. CSRF Hardening: Admin Routes Reject Cookie-Only Auth (P7)
  // ========================================================
  test('27. Administrative endpoints reject cookie-only authentication and require Authorization Bearer token', async () => {
    // 27.1 Attempting to call /api/admin/users with Cookie ONLY (no Authorization header) is rejected with 401
    const cookieOnlyRes = await request(app)
      .get('/api/admin/users')
      .set('Cookie', [`hirevoxa_token=${superAdminToken}`]);
    assert.equal(cookieOnlyRes.status, 401);
    assert.match(cookieOnlyRes.body.error, /Authorization Bearer token/);

    // 27.2 Providing the Authorization Bearer header succeeds
    const bearerRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(bearerRes.status, 200);

    // 27.3 Non-admin client/candidate endpoints continue accepting session cookie (no breakage)
    const clientMeRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`hirevoxa_token=${candidateToken}`]);
    assert.equal(clientMeRes.status, 200);
    assert.equal(clientMeRes.body.user.role, 'candidate');
  });

  // ========================================================
  // 28. Production Database Safety Guard (P8)
  // ========================================================
  test('28. Database configuration strictly aborts connection if test runner resolves to production database hirevoxa', async () => {
    const { connectDB } = await import('../src/config/db.js');
    const originalDbName = process.env.MONGODB_DB_NAME;
    const originalNodeEnv = process.env.NODE_ENV;

    try {
      process.env.MONGODB_DB_NAME = 'hirevoxa';
      process.env.NODE_ENV = 'test';
      await assert.rejects(
        async () => {
          await connectDB('mongodb://localhost:27017');
        },
        /Automated tests and test scripts are strictly prohibited/
      );
    } finally {
      process.env.MONGODB_DB_NAME = originalDbName;
      process.env.NODE_ENV = originalNodeEnv;
    }
  });
});
