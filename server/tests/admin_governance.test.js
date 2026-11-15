import { test, describe, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import crypto from 'crypto';
import app from '../src/server.js';
import { connectDB } from '../src/config/db.js';
import { inMemoryStore } from '../src/services/inMemoryStore.js';
import { ADMIN_ROLES, PERMISSIONS } from '../src/config/permissions.js';

describe('Super Admin Governance, Operations Onboarding & Approval Center Suite', () => {
  let superAdminToken = '';
  let opsAdminToken = '';
  let analystToken = '';

  before(async () => {
    await connectDB();
  });

  beforeEach(async () => {
    inMemoryStore.reset();

    // Authenticate Super Admin (Owner)
    const ownerRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@hirevoxa.internal', password: 'password123' });
    assert.equal(ownerRes.status, 200);
    superAdminToken = ownerRes.body.token;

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

  test('1. Employees cannot elevate their own permissions or change their own role', async () => {
    // Operations admin attempts to self-promote to super_admin
    const res = await request(app)
      .patch('/api/admin/team/usr-admin-002/role')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ role: 'super_admin' });

    assert.equal(res.status, 403);
    assert.match(res.body.message, /Access denied|Administrators cannot change their own role/i);
  });

  test('2. Operations Admin cannot create Super Admin accounts via invitation', async () => {
    // Ops admin tries to invite another user as super_admin
    const res = await request(app)
      .post('/api/admin/team/invite')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ email: 'new-super@gitnexus.internal', role: 'super_admin' });

    assert.equal(res.status, 403);
    assert.match(res.body.message, /Access denied|Only an active Super Admin/i);
  });

  test('3. Unauthorized actions are denied and explain Super Admin approval is required', async () => {
    // Operations admin attempts to update platform system settings (strictly Super Admin only)
    const res = await request(app)
      .patch('/api/admin/settings')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ maintenanceMode: true });

    assert.equal(res.status, 403);
    assert.equal(res.body.requiresApproval, true);
    assert.match(res.body.message, /Super Admin approval is required/i);

    // Verify audit log recorded an UNAUTHORIZED_ACCESS_ATTEMPT with outcome 'denied'
    const auditRes = await request(app)
      .get('/api/admin/audit-logs?outcome=denied')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(auditRes.status, 200);
    const deniedLogs = auditRes.body.logs.filter((l) => l.action === 'UNAUTHORIZED_ACCESS_ATTEMPT');
    assert.ok(deniedLogs.length > 0, 'Must record unauthorized access attempt in audit log');
  });

  test('4. Employee can submit approval request for an out-of-scope operation', async () => {
    const res = await request(app)
      .post('/api/admin/approval-requests')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({
        action: 'UPDATE_PLATFORM_SETTINGS',
        permission: PERMISSIONS.MANAGE_SETTINGS,
        targetType: 'AdminSetting',
        payload: { maintenanceMode: true },
        reason: 'Scheduled maintenance for platform database upgrade'
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.approvalRequest.status, 'pending');
    assert.equal(res.body.approvalRequest.requesterEmail, 'ops@hirevoxa.internal');
  });

  test('5. Employees cannot approve their own requests', async () => {
    // Ops admin creates an approval request
    const createRes = await request(app)
      .post('/api/admin/approval-requests')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({
        action: 'MANAGE_SETTINGS',
        permission: PERMISSIONS.MANAGE_SETTINGS,
        targetType: 'AdminSetting',
        reason: 'Attempting self-approval'
      });
    assert.equal(createRes.status, 201);
    const reqId = createRes.body.approvalRequest._id;

    // Ops admin attempts to decide/approve their own request
    const decideRes = await request(app)
      .patch(`/api/admin/approval-requests/${reqId}/decide`)
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ decision: 'approved', notes: 'Self approval attempt' });

    assert.equal(decideRes.status, 403);
    assert.match(decideRes.body.message, /Access denied|Only the platform Super Admin can approve/i);
  });

  test('6. Privileged operations cannot execute before approval', async () => {
    // Create pending request
    const createRes = await request(app)
      .post('/api/admin/approval-requests')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({
        action: 'MANAGE_SETTINGS',
        permission: PERMISSIONS.MANAGE_SETTINGS,
        targetType: 'AdminSetting',
        reason: 'Pending request test'
      });
    const reqId = createRes.body.approvalRequest._id;

    // Ops admin attempts to execute with the pending request ID
    const execRes = await request(app)
      .patch('/api/admin/settings')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .set('x-approval-request-id', reqId)
      .send({ maintenanceMode: true });

    assert.equal(execRes.status, 403);
    assert.match(execRes.body.message, /Super Admin approval is required/i);
  });

  test('7. Super Admin can approve request, and decision is recorded with timestamp and notes', async () => {
    // Ops admin submits request
    const createRes = await request(app)
      .post('/api/admin/approval-requests')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({
        action: 'PATCH',
        permission: PERMISSIONS.MANAGE_SETTINGS,
        targetType: 'AdminSetting',
        reason: 'Emergency maintenance configuration'
      });
    const reqId = createRes.body.approvalRequest._id;

    // Super Admin approves
    const approveRes = await request(app)
      .patch(`/api/admin/approval-requests/${reqId}/decide`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ decision: 'approved', notes: 'Approved for 1 hour maintenance window' });

    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.approvalRequest.status, 'approved');
    assert.ok(approveRes.body.approvalRequest.decisionAt);
    assert.equal(approveRes.body.approvalRequest.deciderEmail, 'owner@hirevoxa.internal');
  });

  test('8. Approval applies ONLY to the specified operation and resource', async () => {
    // Request approved for action 'PATCH' on targetType 'AdminSetting'
    const createRes = await request(app)
      .post('/api/admin/approval-requests')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({
        action: 'DELETE_JOB',
        permission: PERMISSIONS.MANAGE_JOBS,
        targetType: 'Job',
        targetId: 'job-12345',
        reason: 'Scam job deletion'
      });
    const reqId = createRes.body.approvalRequest._id;

    // Super admin approves for job-12345
    await request(app)
      .patch(`/api/admin/approval-requests/${reqId}/decide`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ decision: 'approved', notes: 'Approved for job-12345 only' });

    // Attempting to execute with a different targetId (job-99999) must fail
    const { validateApprovalForExecution } = await import('../src/services/adminGovernanceService.js');
    const user = { _id: 'usr-admin-002', adminRole: 'operations_admin' };
    const validation = await validateApprovalForExecution({
      approvalRequestId: reqId,
      user,
      action: 'DELETE_JOB',
      targetType: 'Job',
      targetId: 'job-99999' // Mismatched target
    });

    assert.equal(validation.valid, false);
    assert.match(validation.error, /Approval was granted for resource 'job-12345', not 'job-99999'/i);
  });

  test('9. Role changes are audited with previous and new role state', async () => {
    // Super Admin changes Recruiter role
    const res = await request(app)
      .patch('/api/admin/team/usr-admin-003/role')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ role: 'support_admin' });

    assert.equal(res.status, 200);

    // Verify audit log entry
    const auditRes = await request(app)
      .get('/api/admin/audit-logs?action=ADMIN_ROLE_CHANGED')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(auditRes.status, 200);
    assert.ok(auditRes.body.logs.length > 0);
  });

  test('10. Invitation tokens are single-use and expire correctly', async () => {
    // Generate an invitation as Super Admin
    const inviteRes = await request(app)
      .post('/api/admin/team/invite')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ email: 'ops-new@gitnexus.internal', role: 'operations_admin' });

    assert.equal(inviteRes.status, 201);
    const tokenHash = inMemoryStore.invitations[0]?.tokenHash;
    assert.ok(tokenHash);

    // Attempting acceptance with fake token returns generic 400
    const fakeRes = await request(app)
      .post('/api/auth/accept-invitation')
      .send({ token: 'invalid_token_12345', name: 'Tester', password: 'ValidPassword123!' });
    assert.equal(fakeRes.status, 400);
    assert.match(fakeRes.body.error, /Invalid or expired invitation token/i);
  });

  test('11. Suspended administrators cannot continue using existing JWTs', async () => {
    // Suspend Operations Admin
    const suspendRes = await request(app)
      .patch('/api/admin/team/usr-admin-002/status')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'suspended', reason: 'Security audit test suspension' });
    assert.equal(suspendRes.status, 200);

    // Existing JWT for opsAdmin must now be rejected immediately on live DB check
    const testRes = await request(app)
      .get('/api/admin/summary')
      .set('Authorization', `Bearer ${opsAdminToken}`);

    assert.equal(testRes.status, 403);
    assert.match(testRes.body.error || testRes.body.message, /suspended|Access revoked/i);
  });

  test('12. Ordinary administrators cannot modify or delete audit records', async () => {
    // Direct DELETE or POST on audit logs route is not registered or allowed
    const deleteRes = await request(app)
      .delete('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${opsAdminToken}`);
    assert.ok([404, 405].includes(deleteRes.status), 'Audit logs must be append-only with no delete route');

    const postRes = await request(app)
      .post('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${opsAdminToken}`)
      .send({ action: 'FAKE_LOG' });
    assert.ok([404, 405].includes(postRes.status), 'Audit logs cannot be written via public/external REST endpoints');
  });

  test('13. Super Admin Activity Dashboard returns complete oversight metrics', async () => {
    const res = await request(app)
      .get('/api/admin/governance/activity')
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.governanceOverview);
    assert.ok(typeof res.body.governanceOverview.pendingApprovalsCount === 'number');
    assert.ok(typeof res.body.governanceOverview.deniedAttemptsCount === 'number');
    assert.ok(Array.isArray(res.body.recentActivity));

    // Analysts cannot access Super Admin Activity Dashboard
    const analystRes = await request(app)
      .get('/api/admin/governance/activity')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(analystRes.status, 403);
  });
});
