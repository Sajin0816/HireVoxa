import mongoose from 'mongoose';
import { ADMIN_ROLES } from '../config/permissions.js';

const approvalRequestSchema = new mongoose.Schema(
  {
    requesterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    requesterEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    requesterName: {
      type: String,
      required: true,
      trim: true
    },
    requesterRole: {
      type: String,
      required: true,
      enum: Object.values(ADMIN_ROLES)
    },
    action: {
      type: String,
      required: true,
      index: true
    },
    permission: {
      type: String,
      required: true,
      index: true
    },
    targetType: {
      type: String,
      required: true,
      index: true
    },
    targetId: {
      type: String,
      default: '',
      index: true
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    reason: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'executed', 'expired'],
      default: 'pending',
      index: true
    },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    deciderEmail: {
      type: String,
      default: ''
    },
    decisionAt: {
      type: Date,
      default: null
    },
    decisionNotes: {
      type: String,
      default: ''
    },
    executedAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours validity
      index: true
    }
  },
  { timestamps: true }
);

approvalRequestSchema.index({ status: 1, createdAt: -1 });
approvalRequestSchema.index({ requesterId: 1, createdAt: -1 });

export const ApprovalRequest =
  mongoose.models.ApprovalRequest || mongoose.model('ApprovalRequest', approvalRequestSchema);
