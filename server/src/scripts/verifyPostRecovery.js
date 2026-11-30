import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { connectDB, disconnectDB, getDbMode, getDbName } from '../config/db.js';
import { User } from '../models/User.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function verifyPostRecovery() {
  console.log('=== GITNEXUS POST-RECOVERY DATABASE AUDIT ===');
  try {
    await connectDB();
    const activeDbName = await getDbName();
    const actualMongooseDb = mongoose.connection.db.databaseName;

    if (actualMongooseDb !== 'hirevoxa_qa') {
      console.error(`FATAL SAFETY ERROR: Connected database is '${actualMongooseDb}', NOT 'hirevoxa_qa'. Aborting immediately.`);
      await disconnectDB();
      process.exit(1);
    }

    const usersColl = mongoose.connection.db.collection('users');
    const auditColl = mongoose.connection.db.collection('auditlogs');

    // 1. Primary Owner Count & Invariant
    const primaryOwners = await usersColl.find({ isPrimaryOwner: true }).toArray();

    // 2. New Owner details
    const newOwner = await usersColl.findOne({ email: 'chimmatsingh59@gmail.com' });

    // 3. Synthetic Previous Owner details
    const oldOwner = await usersColl.findOne({ email: 'qa+superadmin-1794506891360@example.com' });

    // 4. Index Inspection
    const indexes = await usersColl.indexes();
    const ownerIndex = indexes.find((idx) => idx.name === 'isPrimaryOwner_1');

    // 5. Audit Log Inspection
    const recoveryAudits = await auditColl
      .find({
        action: { $in: ['ADMIN_BOOTSTRAP_RECOVERY', 'ADMIN_STATUS_UPDATED'] }
      })
      .sort({ createdAt: -1 })
      .limit(6)
      .toArray();

    // Verify password is stored only as a valid bcrypt hash, never plaintext
    const isNewOwnerPasswordHashed = Boolean(
      newOwner &&
      typeof newOwner.password === 'string' &&
      newOwner.password.startsWith('$2') &&
      newOwner.password.length >= 60
    );

    const isOldOwnerPasswordHashed = Boolean(
      oldOwner &&
      typeof oldOwner.password === 'string' &&
      oldOwner.password.startsWith('$2')
    );

    const result = {
      timestamp: new Date().toISOString(),
      connectedDatabase: actualMongooseDb,
      databaseConfigured: activeDbName,
      isQaDatabaseVerified: actualMongooseDb === 'hirevoxa_qa',
      primaryOwnersCount: primaryOwners.length,
      singleOwnerInvariantSatisfied: primaryOwners.length === 1,
      newOwnerVerified: {
        found: Boolean(newOwner),
        email: newOwner?.email,
        name: newOwner?.name,
        role: newOwner?.role,
        adminRole: newOwner?.adminRole,
        status: newOwner?.status,
        isPrimaryOwner: newOwner?.isPrimaryOwner,
        tokenVersion: newOwner?.tokenVersion,
        isPasswordProperlyHashed: isNewOwnerPasswordHashed,
        passwordHashAlgorithm: isNewOwnerPasswordHashed ? 'bcrypt' : 'INVALID'
      },
      predecessorVerified: {
        found: Boolean(oldOwner),
        email: oldOwner?.email,
        name: oldOwner?.name,
        role: oldOwner?.role,
        adminRole: oldOwner?.adminRole,
        status: oldOwner?.status,
        isPrimaryOwner: oldOwner?.isPrimaryOwner,
        tokenVersion: oldOwner?.tokenVersion,
        suspendedReason: oldOwner?.suspendedReason,
        isPasswordProperlyHashed: isOldOwnerPasswordHashed
      },
      partialUniqueOwnerIndex: {
        name: ownerIndex?.name,
        isActive: Boolean(ownerIndex),
        isUnique: Boolean(ownerIndex?.unique),
        partialFilterExpression: ownerIndex?.partialFilterExpression
      },
      recentRecoveryAuditEvents: recoveryAudits.map((a) => ({
        id: String(a._id),
        action: a.action,
        outcome: a.outcome,
        reason: a.reason,
        targetId: a.targetId,
        details: a.details,
        createdAt: a.createdAt
      }))
    };

    console.log(JSON.stringify(result, null, 2));
    await disconnectDB();
    console.log('=== POST-RECOVERY AUDIT COMPLETED SUCCESSFULLY ===');
    process.exit(0);
  } catch (err) {
    console.error(`[Post-Recovery Audit Error] ${err.message}`);
    await disconnectDB().catch(() => {});
    process.exit(1);
  }
}

verifyPostRecovery();
