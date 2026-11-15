import mongoose from 'mongoose';

const rateLimitAttemptSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    count: { type: Number, default: 1 },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

// TTL index to automatically purge expired rate limit keys
rateLimitAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitAttempt =
  mongoose.models.RateLimitAttempt ||
  mongoose.model('RateLimitAttempt', rateLimitAttemptSchema);
