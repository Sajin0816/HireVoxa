import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { connectDB, disconnectDB, getDbMode, getDbName } from '../config/db.js';
import { User } from '../models/User.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function verifyPreflight() {
  console.log('=== GITNEXUS PRE-FLIGHT OWNER & DATABASE VERIFICATION ===');
  try {
    const conn = await connectDB();
    const mode = getDbMode();
    const activeDbName = await getDbName();
    const actualMongooseDb = mongoose.connection.db.databaseName;

    // Fail-safe check: Connected database must strictly match hirevoxa_qa
    if (actualMongooseDb !== 'hirevoxa_qa') {
      console.error(`FATAL SAFETY ERROR: Connected database is '${actualMongooseDb}', NOT 'hirevoxa_qa'. Aborting immediately.`);
      await disconnectDB();
      process.exit(1);
    }

    const usersColl = mongoose.connection.db.collection('users');

    // 1. Primary Owner Count & Invariant
    const primaryOwners = await User.find({ isPrimaryOwner: true }).select('name email role adminRole status isPrimaryOwner tokenVersion');

    // 2. Intended New Owner Check
    const intendedTarget = await User.findOne({ email: 'chimmatsingh59@gmail.com' }).select('name email role adminRole status isPrimaryOwner tokenVersion');

    // 3. Existing Synthetic Owner Check
    const existingOwner = await User.findOne({ email: 'qa+superadmin-1794506891360@example.com' }).select('name email role adminRole status isPrimaryOwner tokenVersion');

    // 4. Index Inspection
    const indexes = await usersColl.indexes();
    const ownerIndex = indexes.find((idx) => idx.name === 'isPrimaryOwner_1');

    const summary = {
      timestamp: new Date().toISOString(),
      connectedDatabase: actualMongooseDb,
      databaseConfigured: activeDbName,
      dbMode: mode,
      isQaDatabaseVerified: actualMongooseDb === 'hirevoxa_qa',
      primaryOwnersCount: primaryOwners.length,
      singleOwnerInvariantSatisfied: primaryOwners.length === 1,
      primaryOwners: primaryOwners.map((u) => ({
        email: u.email,
        name: u.name,
        role: u.role,
        adminRole: u.adminRole,
        status: u.status,
        isPrimaryOwner: u.isPrimaryOwner,
        tokenVersion: u.tokenVersion
      })),
      intendedNewOwnerStatus: {
        email: 'chimmatsingh59@gmail.com',
        exists: Boolean(intendedTarget),
        details: intendedTarget ? intendedTarget.toObject() : null
      },
      currentOwnerStatus: {
        email: 'qa+superadmin-1794506891360@example.com',
        exists: Boolean(existingOwner),
        isPrimaryOwner: existingOwner ? existingOwner.isPrimaryOwner : false,
        status: existingOwner ? existingOwner.status : null,
        adminRole: existingOwner ? existingOwner.adminRole : null,
        tokenVersion: existingOwner ? existingOwner.tokenVersion : null
      },
      partialUniqueOwnerIndex: {
        name: ownerIndex ? ownerIndex.name : null,
        isActive: Boolean(ownerIndex),
        isUnique: ownerIndex ? Boolean(ownerIndex.unique) : false,
        partialFilterExpression: ownerIndex ? ownerIndex.partialFilterExpression : null
      }
    };

    console.log(JSON.stringify(summary, null, 2));
    await disconnectDB();
    console.log('=== VERIFICATION COMPLETED SUCCESSFULLY ===');
    process.exit(0);
  } catch (err) {
    console.error(`[Preflight Verification Error] ${err.message}`);
    await disconnectDB().catch(() => {});
    process.exit(1);
  }
}

verifyPreflight();
