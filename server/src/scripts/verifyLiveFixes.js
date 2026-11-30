import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB, disconnectDB, getDbName } from '../config/db.js';
import { User } from '../models/User.js';
import { AdminInvitation } from '../models/AdminInvitation.js';
import { AuditLog } from '../models/AuditLog.js';
import { ADMIN_ROLES } from '../config/permissions.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const JWT_SECRET = process.env.JWT_SECRET || 'hirevoxa_jwt_secret_dev_2026';

function signToken(user, tokenVersionOverride = null) {
  return jwt.sign(
    {
      id: String(user._id),
      email: user.email,
      role: user.role,
      adminRole: user.adminRole,
      status: user.status,
      name: user.name,
      tokenVersion: tokenVersionOverride !== null ? tokenVersionOverride : (user.tokenVersion || 0)
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

async function runLiveVerification() {
  console.log('================================================================');
  console.log('   GITNEXUS LIVE QA ACCEPTANCE VERIFICATION');
  console.log('   Target Database: hirevoxa_qa');
  console.log('================================================================\n');

  try {
    await connectDB();
    const activeDb = await getDbName();
    const mongooseDb = mongoose.connection.db.databaseName;

    if (activeDb !== 'hirevoxa_qa' || mongooseDb !== 'hirevoxa_qa') {
      throw new Error(`CRITICAL ABORT: Connected DB is '${mongooseDb}', expected 'hirevoxa_qa'.`);
    }
    console.log(`[PASS] DB Isolation Confirmed: Database name is exactly '${mongooseDb}'.`);

    // Verify Primary Owner
    const primaryOwner = await User.findOne({ email: 'chimmatsingh59@gmail.com', role: 'admin' });
    if (!primaryOwner) {
      throw new Error('Primary Owner chimmatsingh59@gmail.com not found in hirevoxa_qa.');
    }
    console.log(`[PASS] Primary Owner Authenticated: ${primaryOwner.email} (tokenVersion: ${primaryOwner.tokenVersion})`);

    const ownerToken = signToken(primaryOwner);
    const baseUrl = 'http://localhost:5000/api';

    // -------------------------------------------------------------
    // STEP 1: Test Email Provider Health Endpoint
    // -------------------------------------------------------------
    console.log('\n--- Step 1: Testing /api/admin/email-status ---');
    const emailStatusRes = await fetch(`${baseUrl}/admin/email-status`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const emailStatusData = await emailStatusRes.json();
    console.log('Email Status Response:', emailStatusRes.status, emailStatusData);
    if (emailStatusRes.status !== 200 || !emailStatusData.emailStatus) {
      throw new Error('Email status endpoint failed.');
    }
    if (emailStatusData.emailStatus.apiKey || emailStatusData.emailStatus.password) {
      throw new Error('CRITICAL SECURITY VIOLATION: Email status endpoint exposed secrets!');
    }
    console.log('[PASS] Email status reported cleanly with zero credential exposure.');
    console.log(`       configured: ${emailStatusData.emailStatus.configured}, provider: ${emailStatusData.emailStatus.provider}`);

    // -------------------------------------------------------------
    // STEP 2: Test Admin Invitation with Unconfigured Email
    // -------------------------------------------------------------
    console.log('\n--- Step 2: Testing POST /api/admin/team/invite (Honest Delivery) ---');
    const testInviteEmail = `qa-invite-test-${Date.now()}@example.internal`;
    const inviteRes = await fetch(`${baseUrl}/admin/team/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({
        email: testInviteEmail,
        role: ADMIN_ROLES.RECRUITER
      })
    });
    const inviteData = await inviteRes.json();
    console.log('Invite Response Status:', inviteRes.status, inviteData);
    if (inviteRes.status !== 201) {
      throw new Error(`Invite endpoint failed with status ${inviteRes.status}`);
    }
    if (inviteData.deliveryStatus !== 'blocked') {
      throw new Error(`Expected deliveryStatus 'blocked', got '${inviteData.deliveryStatus}'`);
    }
    if (!inviteData.message.includes('invitation NOT delivered')) {
      throw new Error(`Expected dishonest delivery warning in message, got: '${inviteData.message}'`);
    }
    console.log('[PASS] Invitation created with honest deliveryStatus: blocked.');

    const inviteDoc = await AdminInvitation.findById(inviteData.invitation.id);
    if (!inviteDoc || inviteDoc.deliveryStatus !== 'blocked' || inviteDoc.status !== 'pending') {
      throw new Error('AdminInvitation document state mismatch in MongoDB.');
    }
    console.log('[PASS] AdminInvitation stored in MongoDB with status: pending, deliveryStatus: blocked.');

    // -------------------------------------------------------------
    // STEP 3: Test Resend Invitation
    // -------------------------------------------------------------
    console.log('\n--- Step 3: Testing POST /api/admin/team/invitations/:id/resend ---');
    const resendRes = await fetch(`${baseUrl}/admin/team/invitations/${inviteDoc._id}/resend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const resendData = await resendRes.json();
    console.log('Resend Response Status:', resendRes.status, resendData);
    if (resendRes.status !== 200 || resendData.deliveryStatus !== 'blocked') {
      throw new Error('Resend endpoint failed or returned dishonest delivery status.');
    }
    console.log('[PASS] Resend refreshed token and preserved deliveryStatus: blocked.');

    // -------------------------------------------------------------
    // STEP 4: Test Revoke Invitation
    // -------------------------------------------------------------
    console.log('\n--- Step 4: Testing DELETE /api/admin/team/invitations/:id ---');
    const revokeInvRes = await fetch(`${baseUrl}/admin/team/invitations/${inviteDoc._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const revokeInvData = await revokeInvRes.json();
    console.log('Revoke Invitation Status:', revokeInvRes.status, revokeInvData);
    if (revokeInvRes.status !== 200 || !revokeInvData.success) {
      throw new Error('Revoke invitation endpoint failed.');
    }

    const postRevokeDoc = await AdminInvitation.findById(inviteDoc._id);
    if (postRevokeDoc.status !== 'revoked') {
      throw new Error(`Expected invitation status 'revoked', got '${postRevokeDoc.status}'`);
    }
    console.log('[PASS] Invitation successfully revoked in database.');

    // Clean up test invitation
    await AdminInvitation.deleteOne({ _id: inviteDoc._id });
    console.log('[CLEANUP] Deleted test invitation record.');

    // -------------------------------------------------------------
    // STEP 5: Test Role Change & Immediate Session Invalidation
    // -------------------------------------------------------------
    console.log('\n--- Step 5: Testing Role Change & Session Invalidation ---');
    // Create temporary admin in QA DB
    const testAdminEmail = `qa-temp-admin-${Date.now()}@example.internal`;
    const tempAdmin = await User.create({
      name: 'QA Temp Admin',
      email: testAdminEmail,
      password: 'TemporaryPasswordHash123$',
      role: 'admin',
      adminRole: ADMIN_ROLES.OPERATIONS_ADMIN,
      status: 'active',
      tokenVersion: 1
    });
    console.log(`Created test admin: ${tempAdmin.email} (adminRole: operations_admin, tokenVersion: 1)`);

    // Sign JWT version 1
    const tempAdminTokenV1 = signToken(tempAdmin, 1);

    // Verify test admin can access operations summary
    const testAdminCheck1 = await fetch(`${baseUrl}/admin/summary`, {
      headers: { Authorization: `Bearer ${tempAdminTokenV1}` }
    });
    console.log('Test Admin initial access check:', testAdminCheck1.status);
    if (testAdminCheck1.status !== 200) {
      throw new Error(`Initial access check failed with status ${testAdminCheck1.status}`);
    }
    console.log('[PASS] Test admin has initial access (tokenVersion: 1).');

    // Primary Owner demotes test admin to Analyst
    const roleChangeRes = await fetch(`${baseUrl}/admin/team/${tempAdmin._id}/role`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({ role: ADMIN_ROLES.ANALYST })
    });
    const roleChangeData = await roleChangeRes.json();
    console.log('Role Change Status:', roleChangeRes.status, roleChangeData.message);
    if (roleChangeRes.status !== 200) {
      throw new Error(`Role change failed with status ${roleChangeRes.status}`);
    }

    // Refresh tempAdmin from DB
    const updatedTempAdmin = await User.findById(tempAdmin._id);
    if (updatedTempAdmin.adminRole !== ADMIN_ROLES.ANALYST || updatedTempAdmin.tokenVersion !== 2) {
      throw new Error(`Role or tokenVersion mismatch in DB: role=${updatedTempAdmin.adminRole}, tv=${updatedTempAdmin.tokenVersion}`);
    }
    console.log(`[PASS] DB Updated: role=analyst, tokenVersion bumped to ${updatedTempAdmin.tokenVersion}.`);

    // Verify prior JWT (version 1) is immediately rejected
    const testAdminCheckStale = await fetch(`${baseUrl}/admin/summary`, {
      headers: { Authorization: `Bearer ${tempAdminTokenV1}` }
    });
    const staleData = await testAdminCheckStale.json();
    console.log('Stale Token access check status:', testAdminCheckStale.status, staleData);
    if (testAdminCheckStale.status !== 401) {
      throw new Error(`Expected 401 session revoked for stale token, got ${testAdminCheckStale.status}`);
    }
    console.log('[PASS] Stale JWT session immediately rejected with HTTP 401 Session Revoked.');

    // -------------------------------------------------------------
    // STEP 6: Test Dedicated Role Revocation (POST /api/admin/team/:id/revoke)
    // -------------------------------------------------------------
    console.log('\n--- Step 6: Testing Dedicated POST /api/admin/team/:id/revoke ---');
    // Sign token with version 2 (Analyst)
    const tempAdminTokenV2 = signToken(updatedTempAdmin, 2);

    const revokeAccessRes = await fetch(`${baseUrl}/admin/team/${tempAdmin._id}/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({ reason: 'QA acceptance test access revocation' })
    });
    const revokeAccessData = await revokeAccessRes.json();
    console.log('Revoke Access Status:', revokeAccessRes.status, revokeAccessData.message);
    if (revokeAccessRes.status !== 200 || !revokeAccessData.success) {
      throw new Error(`Revoke access failed with status ${revokeAccessRes.status}`);
    }

    // Refresh tempAdmin from DB
    const revokedTempAdmin = await User.findById(tempAdmin._id);
    if (revokedTempAdmin.status !== 'suspended' || revokedTempAdmin.tokenVersion !== 3) {
      throw new Error(`Revocation state mismatch: status=${revokedTempAdmin.status}, tv=${revokedTempAdmin.tokenVersion}`);
    }
    console.log(`[PASS] DB Updated: status=suspended, tokenVersion bumped to ${revokedTempAdmin.tokenVersion}.`);

    // Verify JWT version 2 is now rejected
    const testAdminCheckV2 = await fetch(`${baseUrl}/admin/summary`, {
      headers: { Authorization: `Bearer ${tempAdminTokenV2}` }
    });
    console.log('Revoked Admin Token check status:', testAdminCheckV2.status);
    if (testAdminCheckV2.status !== 401 && testAdminCheckV2.status !== 403) {
      throw new Error(`Expected 401 or 403 for revoked admin token, got ${testAdminCheckV2.status}`);
    }
    console.log('[PASS] Revoked admin token rejected immediately.');

    // Verify audit log
    const auditEntry = await AuditLog.findOne({
      action: 'ADMIN_ACCESS_REVOKED',
      targetId: String(tempAdmin._id)
    });
    if (!auditEntry) {
      throw new Error('Audit log entry for ADMIN_ACCESS_REVOKED not found.');
    }
    console.log(`[PASS] Audit log verified: ${auditEntry.action} (targetId: ${auditEntry.targetId})`);

    // -------------------------------------------------------------
    // STEP 7: Primary Owner Immunity Safeguards
    // -------------------------------------------------------------
    console.log('\n--- Step 7: Testing Primary Owner Immunity ---');
    const ownerRevokeAttempt = await fetch(`${baseUrl}/admin/team/${primaryOwner._id}/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`
      },
      body: JSON.stringify({ reason: 'Self revoke attempt' })
    });
    console.log('Primary Owner Revoke Attempt Status:', ownerRevokeAttempt.status);
    if (ownerRevokeAttempt.status !== 403) {
      throw new Error(`Expected 403 for owner revoke attempt, got ${ownerRevokeAttempt.status}`);
    }
    console.log('[PASS] Primary Owner self-revocation strictly blocked with HTTP 403.');

    // Clean up temporary admin
    await User.deleteOne({ _id: tempAdmin._id });
    console.log('\n[CLEANUP] Deleted temporary test admin document.');

    console.log('\n================================================================');
    console.log('   ALL LIVE ACCEPTANCE VERIFICATIONS PASSED (100% GREEN)');
    console.log('================================================================');
  } catch (err) {
    console.error('\n[FATAL ERROR]', err.message);
    process.exit(1);
  } finally {
    await disconnectDB();
  }
}

runLiveVerification();
