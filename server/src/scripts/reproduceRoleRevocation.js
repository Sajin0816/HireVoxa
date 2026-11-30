import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { AdminInvitation } from '../models/AdminInvitation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const JWT_SECRET = process.env.JWT_SECRET || 'hirevoxa_jwt_secret_dev_2026';

async function reproduce() {
  console.log('=== REPRODUCING ROLE REVOCATION & INVITATION ISSUES ===');
  await connectDB();
  const primaryOwner = await User.findOne({ email: 'chimmatsingh59@gmail.com' });
  if (!primaryOwner) throw new Error('Primary Owner chimmatsingh59@gmail.com not found');

  const token = jwt.sign(
    {
      id: String(primaryOwner._id),
      email: primaryOwner.email,
      role: primaryOwner.role,
      adminRole: primaryOwner.adminRole,
      status: primaryOwner.status,
      name: primaryOwner.name,
      isPrimaryOwner: true,
      tokenVersion: primaryOwner.tokenVersion
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );

  const baseUrl = 'http://localhost:5000';

  // 1. Check Invite Admin endpoint (Team invite)
  console.log('\n--- 1. Testing POST /api/admin/team/invite ---');
  const inviteRes = await fetch(`${baseUrl}/api/admin/team/invite`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email: 'test_invite_probe@example.com',
      role: 'recruiter',
      name: 'Probe Recruiter'
    })
  });
  const inviteData = await inviteRes.json();
  console.log('Invite Response Status:', inviteRes.status);
  console.log('Invite Response Body:', inviteData);

  // Clean up the probe invitation immediately
  if (inviteData.invitation?.id) {
    await AdminInvitation.deleteOne({ _id: inviteData.invitation.id });
  }

  // 2. Test Revoking an Invitation via DELETE /api/admin/team/invitations/:id
  console.log('\n--- 2. Testing DELETE /api/admin/team/invitations/:id ---');
  const tempInvite = await AdminInvitation.create({
    email: 'temp_revoke_inv@example.com',
    role: 'recruiter',
    tokenHash: 'temp-hash-' + Date.now(),
    expiresAt: new Date(Date.now() + 86400000),
    status: 'pending',
    invitedBy: primaryOwner._id,
    inviterEmail: primaryOwner.email
  });
  const revokeInvRes = await fetch(`${baseUrl}/api/admin/team/invitations/${tempInvite._id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  console.log('Revoke Inv Status:', revokeInvRes.status);
  console.log('Revoke Inv Body:', await revokeInvRes.json());
  await AdminInvitation.deleteOne({ _id: tempInvite._id });

  // 3. Test changing role of an Operations Admin -> Recruiter -> Analyst
  console.log('\n--- 3. Testing PATCH /api/admin/team/:id/role ---');
  const tempMember = await User.create({
    name: 'Temporary Admin Member',
    email: 'temp_member_test@example.com',
    password: 'Password123!',
    role: 'admin',
    adminRole: 'operations_admin',
    status: 'active',
    tokenVersion: 1
  });

  const changeRoleRes = await fetch(`${baseUrl}/api/admin/team/${tempMember._id}/role`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ role: 'analyst' })
  });
  console.log('Change Role Status:', changeRoleRes.status);
  console.log('Change Role Body:', await changeRoleRes.json());

  // 4. Test suspending an administrator
  console.log('\n--- 4. Testing PATCH /api/admin/team/:id/status (suspend) ---');
  const suspendRes = await fetch(`${baseUrl}/api/admin/team/${tempMember._id}/status`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ status: 'suspended', reason: 'Performance audit' })
  });
  console.log('Suspend Status:', suspendRes.status);
  console.log('Suspend Body:', await suspendRes.json());

  // Check if tokenVersion was incremented on suspend
  const freshTempMember = await User.findById(tempMember._id);
  console.log('After suspend tokenVersion:', freshTempMember.tokenVersion, '(Original was 1)');

  // 5. Test restoring a suspended administrator
  console.log('\n--- 5. Testing PATCH /api/admin/team/:id/status (reactivate) ---');
  const reactivateRes = await fetch(`${baseUrl}/api/admin/team/${tempMember._id}/status`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ status: 'active', reason: 'Reinstated' })
  });
  console.log('Reactivate Status:', reactivateRes.status);
  console.log('Reactivate Body:', await reactivateRes.json());

  // 6. Test what happens if the frontend wants to REVOKE a role
  console.log('\n--- 6. What endpoints exist for revoking admin role? ---');
  const deleteMemberRes = await fetch(`${baseUrl}/api/admin/team/${tempMember._id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  console.log('DELETE /api/admin/team/:id Status:', deleteMemberRes.status);

  // Clean up temporary member
  await User.deleteOne({ _id: tempMember._id });

  await disconnectDB();
  console.log('\n=== REPRODUCTION COMPLETE ===');
}

reproduce().catch(err => {
  console.error('Fatal reproduction error:', err);
  process.exit(1);
});
