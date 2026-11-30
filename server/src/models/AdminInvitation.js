import mongoose from 'mongoose';
import { ADMIN_ROLES } from '../config/permissions.js';

const adminInvitationSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true
    },
    role: {
      type: String,
      required: true,
      enum: Object.values(ADMIN_ROLES),
      default: ADMIN_ROLES.OPERATIONS_ADMIN
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ['pending', 'delivered', 'delivery_failed', 'accepted', 'revoked', 'expired'],
      default: 'pending',
      index: true
    },
    deliveryStatus: {
      type: String,
      enum: ['pending', 'delivered', 'failed', 'blocked'],
      default: 'pending',
      index: true
    },
    deliveryError: {
      type: String,
      default: ''
    },
    lastDeliveredAt: {
      type: Date,
      default: null
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    inviterEmail: {
      type: String,
      trim: true,
      default: ''
    },
    acceptedAt: {
      type: Date,
      default: null
    },
    revokedAt: {
      type: Date,
      default: null
    },
    revokedReason: {
      type: String,
      default: ''
    },
    attemptCount: {
      type: Number,
      default: 0
    },
    maxAttempts: {
      type: Number,
      default: 5
    }
  },
  { timestamps: true }
);

export const AdminInvitation =
  mongoose.models.AdminInvitation || mongoose.model('AdminInvitation', adminInvitationSchema);

