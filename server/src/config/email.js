/**
 * Hirevoxa Authoritative Transactional Email Configuration Module
 *
 * Centralizes Resend email provider configuration, frontend link resolution,
 * environment isolation, and safe secret sanitization.
 */

import { isPreviewDeployment } from './db.js';

/**
 * Returns the configured Resend API key or null.
 * Never throws or logs the key.
 */
export function getResendApiKey() {
  const key = process.env.RESEND_API_KEY;
  if (typeof key === 'string' && key.trim() !== '') {
    return key.trim();
  }
  return null;
}

/**
 * Checks whether transactional email is configured with an active provider key.
 */
export function isEmailConfigured() {
  return Boolean(getResendApiKey());
}

/**
 * Determines whether email service is running in mock/test mode.
 * Evaluates test environment or explicit EMAIL_TEST_MODE flag.
 */
export function isEmailTestMode() {
  if (process.env.NODE_ENV === 'test' || process.env.EMAIL_TEST_MODE === 'true') {
    return true;
  }
  return !isEmailConfigured();
}

/**
 * Authoritative sender email address.
 * Resend provides 'onboarding@resend.dev' for sandbox/unverified domains.
 * In production with custom domain, uses 'Hirevoxa <notifications@hirevoxa.com>'.
 */
export function getEmailFrom() {
  if (process.env.EMAIL_FROM && typeof process.env.EMAIL_FROM === 'string') {
    return process.env.EMAIL_FROM.trim();
  }
  if (process.env.NODE_ENV === 'production' && !isPreviewDeployment()) {
    return 'Hirevoxa <notifications@hirevoxa.com>';
  }
  return 'Hirevoxa <onboarding@resend.dev>';
}

/**
 * Resolves the destination frontend base URL based on the runtime tier.
 * Ensures transactional email action links point to the correct environment.
 */
export function resolveFrontendBaseUrl() {
  if (process.env.CLIENT_URL && typeof process.env.CLIENT_URL === 'string') {
    return process.env.CLIENT_URL.trim().replace(/\/+$/, '');
  }

  if (process.env.NODE_ENV === 'production') {
    if (isPreviewDeployment()) {
      return (process.env.CLIENT_PREVIEW_URL || 'https://hirevoxa-git-verify-final-pre-produ-4da658-himmatchouhan50-6334.vercel.app').replace(/\/+$/, '');
    }
    return 'https://hirevoxa.vercel.app';
  }

  return (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/+$/, '');
}

/**
 * Masks an email address for safe structured logging without leaking user identity.
 * e.g. "candidate@example.com" -> "c***e@example.com"
 */
export function maskEmail(email) {
  if (!email || typeof email !== 'string') return 'unknown';
  const parts = email.split('@');
  if (parts.length !== 2) return 'invalid-email';
  const [local, domain] = parts;
  if (local.length <= 2) {
    return `${local[0]}*@${domain}`;
  }
  return `${local[0]}${'*'.repeat(Math.min(local.length - 2, 4))}${local[local.length - 1]}@${domain}`;
}

