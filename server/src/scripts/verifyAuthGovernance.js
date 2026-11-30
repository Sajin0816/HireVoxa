import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/User.js';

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
      tokenVersion: tokenVersionOverride !== null ? tokenVersionOverride : user.tokenVersion
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

async function verifyAuthAndGovernance() {
  console.log('=== GITNEXUS AUTH & GOVERNANCE AUTHORIZATION AUDIT ===');
  try {
    await connectDB();
    const newOwner = await User.findOne({ email: 'chimmatsingh59@gmail.com' });
    const oldOwner = await User.findOne({ email: 'qa+superadmin-1794506891360@example.com' });

    if (!newOwner) throw new Error('New Primary Owner not found in hirevoxa_qa.');
    if (!oldOwner) throw new Error('Predecessor synthetic owner not found in hirevoxa_qa.');

    const baseUrl = 'http://localhost:5000';

    // 1. Test Stale Predecessor Token (tokenVersion: 0) -> Must be 401
    const staleToken = signToken(oldOwner, 0);
    const staleRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${staleToken}` }
    });
    const staleGovernanceRes = await fetch(`${baseUrl}/api/admin/super-admins`, {
      headers: { Authorization: `Bearer ${staleToken}` }
    });

    // 2. Test Predecessor Token with Current tokenVersion: 1 -> Must be 403/401 because status is suspended
    const suspendedToken = signToken(oldOwner, oldOwner.tokenVersion);
    const suspendedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${suspendedToken}` }
    });

    // 3. Test New Primary Owner Token (tokenVersion: 1) -> Must be 200 OK
    const ownerToken = signToken(newOwner);
    const ownerMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const ownerMeData = await ownerMeRes.json();

    // 4. Test New Primary Owner access to Super Admin Governance list -> Must be 200 OK
    const ownerGovRes = await fetch(`${baseUrl}/api/admin/super-admins`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const ownerGovData = await ownerGovRes.json();

    // 5. Test Non-Primary-Owner Super Admin attempt to access Primary-Owner-only operation -> Must be 403
    // Create temporary mock payload for subordinate admin
    const subAdminToken = jwt.sign(
      {
        id: 'mock-sub-admin-id',
        email: 'subadmin@example.com',
        role: 'admin',
        adminRole: 'super_admin',
        isPrimaryOwner: false,
        status: 'active',
        name: 'Subordinate Admin',
        tokenVersion: 1
      },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const subAdminGovRes = await fetch(`${baseUrl}/api/admin/super-admins`, {
      headers: { Authorization: `Bearer ${subAdminToken}` }
    });

    const subAdminInviteRes = await fetch(`${baseUrl}/api/admin/super-admins/invite`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${subAdminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email: 'probe@example.com', name: 'Probe' })
    });

    const report = {
      staleTokenRejection: {
        testedOldTokenVersion: 0,
        actualDbTokenVersion: oldOwner.tokenVersion,
        authMeStatusCode: staleRes.status,
        governanceStatusCode: staleGovernanceRes.status,
        isStaleSessionRejected: staleRes.status === 401 && staleGovernanceRes.status === 401
      },
      suspendedPredecessorRejection: {
        status: oldOwner.status,
        authMeStatusCode: suspendedRes.status,
        isSuspendedAccountBlocked: suspendedRes.status === 401 || suspendedRes.status === 403
      },
      newPrimaryOwnerAuthMe: {
        statusCode: ownerMeRes.status,
        success: ownerMeData.success,
        email: ownerMeData.user?.email,
        name: ownerMeData.user?.name,
        role: ownerMeData.user?.role,
        adminRole: ownerMeData.user?.adminRole,
        isPrimaryOwner: ownerMeData.user?.isPrimaryOwner,
        tokenVersion: ownerMeData.user?.tokenVersion
      },
      newPrimaryOwnerGovernanceAccess: {
        statusCode: ownerGovRes.status,
        success: ownerGovData.success,
        primaryOwnerEmail: ownerGovData.primaryOwner?.email,
        superAdminCount: ownerGovData.superAdmins?.length
      },
      subordinateAdminPrivilegeSeparation: {
        subAdminSuperAdminListStatus: subAdminGovRes.status,
        subAdminInviteStatus: subAdminInviteRes.status,
        isForbiddenFromPrimaryOwnerActions: subAdminGovRes.status === 403 && subAdminInviteRes.status === 403
      }
    };

    console.log(JSON.stringify(report, null, 2));
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error(`[Auth/Governance Audit Error] ${err.message}`);
    await disconnectDB().catch(() => {});
    process.exit(1);
  }
}

verifyAuthAndGovernance();
