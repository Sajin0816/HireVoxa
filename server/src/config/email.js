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
 * Returns the configured SMTP configuration or null.
 * Never throws or logs credentials.
 */
export function getSmtpConfig() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (
    typeof host === 'string' && host.trim() !== '' &&
    typeof user === 'string' && user.trim() !== '' &&
    typeof pass === 'string' && pass.trim() !== ''
  ) {
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    return {
      host: host.trim(),
      port,
      secure,
      user: user.trim(),
      pass: pass.trim()
    };
  }
  return null;
}

/**
 * Returns the active email provider type: 'smtp', 'resend', 'test', or 'none'.
 */
export function getEmailProviderType() {
  if (getSmtpConfig()) return 'smtp';
  if (getResendApiKey()) return 'resend';
  if (isEmailTestMode()) return 'test';
  return 'none';
}

/**
 * Checks whether transactional email is configured with an active provider key or SMTP host.
 */
export function isEmailConfigured() {
  return Boolean(getResendApiKey() || getSmtpConfig());
}

/**
 * Determines whether email service is running in mock/test mode.
 * Evaluates test environment or explicit EMAIL_TEST_MODE / EMAIL_TEST_TRANSPORT flags.
 */
export function isEmailTestMode() {
  return (
    process.env.EMAIL_TEST_MODE === 'true' ||
    process.env.EMAIL_TEST_TRANSPORT === 'true'
  );
}

/**
 * Returns a sanitized provider status report for health monitoring and UI display.
 * Strictly avoids exposing passwords, tokens, or private keys.
 */
export function getEmailProviderStatus() {
  const smtp = getSmtpConfig();
  const provider = getEmailProviderType();
  const configured = isEmailConfigured();
  const testMode = isEmailTestMode();
  const from = getEmailFrom();

  return {
    configured,
    provider,
    testMode,
    sender: from,
    fromAddress: from,
    smtpHost: smtp ? smtp.host : null,
    smtpPort: smtp ? smtp.port : null,
    smtpSecure: smtp ? smtp.secure : null,
    hasSmtpAuth: Boolean(smtp),
    hasResendApiKey: Boolean(getResendApiKey()),
    status: configured ? 'ready' : (testMode ? 'test-mode' : 'unconfigured')
  };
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

