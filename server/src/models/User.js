import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    role: {
      type: String,
      enum: ['company', 'candidate', 'admin'],
      default: 'company'
    },
    adminRole: {
      type: String,
      enum: ['super_admin', 'operations_admin', 'recruiter', 'support_admin', 'analyst', 'owner', 'ops_admin', null],
      default: null
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
      index: true
    },
    suspendedReason: { type: String, default: '' },
    suspendedAt: { type: Date, default: null },
    companyName: { type: String, trim: true, default: '' },
    companyId: { type: String, trim: true, index: true },
    avatar: {
      type: String,
      default: ''
    },
    accountExecutive: {
      name: { type: String, default: '' },
      role: { type: String, default: '' },
      email: { type: String, default: '' },
      avatar: {
        type: String,
        default: ''
      }
    },
    joinedDate: { type: String, default: '' },
    isDemoRecord: { type: Boolean, default: false },
    isPrimaryOwner: { type: Boolean, default: false },
    failedLoginAttempts: { type: Number, default: 0 },
    lockoutUntil: { type: Date, default: null },
    settings: {
      notificationPreferences: {
        newCandidates: { type: Boolean, default: true },
        interviewReminders: { type: Boolean, default: true },
        weeklyReport: { type: Boolean, default: false }
      },
      emailNotifications: { type: Boolean, default: true }
    },
    resetPasswordToken: { type: String, default: null, index: true },
    resetPasswordExpires: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0 }
  },
  { timestamps: true }
);

// Database-level single-owner constraint: partial unique index permits unlimited non-owners
// but strictly prevents more than one document with isPrimaryOwner: true
userSchema.index({ isPrimaryOwner: 1 }, { unique: true, partialFilterExpression: { isPrimaryOwner: true } });

// Validate that admin accounts always possess an explicit canonical adminRole on creation or role modification
userSchema.pre('validate', function (next) {
  if (this.isPrimaryOwner && this.role !== 'admin') {
    return next(new Error('Only platform administrators can possess isPrimaryOwner privileges.'));
  }
  if (this.role === 'admin') {
    if (this.isNew || this.isModified('role') || this.isModified('adminRole')) {
      const canonicalRoles = ['super_admin', 'operations_admin', 'recruiter', 'support_admin', 'analyst'];
      if (!this.adminRole || !canonicalRoles.includes(this.adminRole)) {
        return next(
          new Error('Admin accounts must be assigned an explicit, canonical adminRole (super_admin, operations_admin, recruiter, support_admin, analyst). Null, empty, or legacy role strings are strictly prohibited for new or modified records.')
        );
      }
    }
  }
  next();
});

// Password hash hook
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (err) {
    next(err);
  }
});

// Compare password helper
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
