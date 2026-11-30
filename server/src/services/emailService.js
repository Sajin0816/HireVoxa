/**
 * Hirevoxa Authoritative Transactional Email Service
 *
 * Implements centralized transactional email notifications using the Resend REST API,
 * supporting all 10 core hiring workflow lifecycle events, deduplication guards,
 * environment isolation, and comprehensive test-mode simulation.
 */

import {
  getResendApiKey,
  getSmtpConfig,
  getEmailProviderType,
  getEmailProviderStatus,
  isEmailConfigured,
  isEmailTestMode,
  getEmailFrom,
  resolveFrontendBaseUrl,
  maskEmail
} from '../config/email.js';

import {
  registrationWelcomeTemplate,
  employerApplicationNotificationTemplate,
  candidateApplicationConfirmationTemplate,
  messageReceivedNotificationTemplate,
  interviewInvitationTemplate,
  interviewStatusNotificationTemplate,
  applicationStatusChangeTemplate,
  adminInvitationTemplate,
  passwordResetTemplate
} from './emailTemplates.js';

import { getDbMode } from '../config/db.js';
import { User } from '../models/User.js';
import { Candidate } from '../models/Candidate.js';
import { Job } from '../models/Job.js';
import { inMemoryStore } from './inMemoryStore.js';

// In-memory capture for test mode and verification
let emailHistory = [];

// Deduplication guard cache: key -> timestamp (ms)
const deduplicationCache = new Map();
const DEDUP_WINDOW_MS = 15000; // 15-second deduplication window

/**
 * Clean up stale deduplication entries periodically
 */
function cleanupDedupCache() {
  const now = Date.now();
  for (const [key, timestamp] of deduplicationCache.entries()) {
    if (now - timestamp > DEDUP_WINDOW_MS * 2) {
      deduplicationCache.delete(key);
    }
  }
}

/**
 * Returns recorded emails (primarily for testing and auditing)
 */
export function getEmailHistory() {
  return [...emailHistory];
}

/**
 * Clears recorded email history and deduplication cache
 */
export function clearEmailHistory() {
  emailHistory = [];
  deduplicationCache.clear();
}

/**
 * Safely resolves a User by ID across both MongoDB and In-Memory modes
 */
export async function resolveUserById(id) {
  if (!id) return null;
  try {
    if (getDbMode() === 'mongodb') {
      return await User.findById(id).lean().catch(() => null);
    }
    return await inMemoryStore.findUserById(id);
  } catch {
    return null;
  }
}

/**
 * Safely resolves a Candidate by ID or userId
 */
export async function resolveCandidate(candidateId, userId) {
  try {
    if (getDbMode() === 'mongodb') {
      if (candidateId) {
        const byId = await Candidate.findById(candidateId).lean().catch(() => null);
        if (byId) return byId;
      }
      if (userId) {
        return await Candidate.findOne({ userId }).lean().catch(() => null);
      }
      return null;
    } else {
      if (candidateId) {
        const byId = await inMemoryStore.findCandidateById(candidateId);
        if (byId) return byId;
      }
      if (userId) {
        return await inMemoryStore.findCandidateByUserId(userId);
      }
      return null;
    }
  } catch {
    return null;
  }
}

let cachedTransporter = null;

/**
 * Returns a cached Nodemailer SMTP transporter if SMTP is configured.
 */
export async function getTransporter() {
  const smtpConfig = getSmtpConfig();
  if (!smtpConfig) return null;
  if (!cachedTransporter) {
    const nodemailer = await import('nodemailer');
    cachedTransporter = nodemailer.default.createTransport({
      host: smtpConfig.host,
      port: smtpConfig.port,
      secure: smtpConfig.secure,
      auth: {
        user: smtpConfig.user,
        pass: smtpConfig.pass
      },
      tls: {
        rejectUnauthorized: true
      }
    });
  }
  return cachedTransporter;
}

/**
 * Verifies live connection to the configured email provider without exposing credentials.
 */
export async function verifyEmailProviderConnection() {
  const provider = getEmailProviderType();
  if (provider === 'smtp') {
    try {
      const transporter = await getTransporter();
      if (!transporter) {
        return { success: false, provider: 'smtp', error: 'SMTP configuration invalid or incomplete.' };
      }
      await transporter.verify();
      return { success: true, provider: 'smtp', message: 'SMTP connection verified successfully.' };
    } catch (err) {
      return { success: false, provider: 'smtp', error: `SMTP verification failed: ${err.message}` };
    }
  } else if (provider === 'resend') {
    const apiKey = getResendApiKey();
    if (!apiKey) {
      return { success: false, provider: 'resend', error: 'Resend API key missing.' };
    }
    return { success: true, provider: 'resend', message: 'Resend API provider configured.' };
  } else if (provider === 'test') {
    return { success: true, provider: 'test', message: 'Email service active in test mode.' };
  }
  return { success: false, provider: 'none', error: 'Email provider not configured. Configure RESEND_API_KEY or SMTP credentials in your environment.' };
}

/**
 * Core transactional email dispatcher.
 * Handles deduplication, test mode interception, SMTP or Resend REST API delivery,
 * and fail-safe error isolation.
 *
 * @param {Object} options
 * @param {string} options.to - Recipient email address
 * @param {string} options.subject - Email subject
 * @param {string} options.html - HTML content
 * @param {string} options.text - Plain-text fallback
 * @param {string} options.eventType - Hiring workflow event identifier
 * @param {string} [options.entityId] - Associated entity ID for deduplication
 * @returns {Promise<{ success: boolean, id?: string, tier: string, error?: string, deduped?: boolean }>}
 */
export async function sendTransactionalEmail({
  to,
  subject,
  html,
  text,
  eventType = 'GENERIC_NOTIFICATION',
  entityId = '',
  bypassDedup = false
}) {
  try {
    if (!to || typeof to !== 'string' || !to.includes('@')) {
      return {
        success: false,
        tier: 'failed',
        error: `Invalid recipient email address: "${to}"`
      };
    }

    const normalizedTo = to.trim().toLowerCase();
    const dedupKey = `${eventType}:${normalizedTo}:${entityId || ''}`;
    const now = Date.now();

    // Deduplication check: only if provider is configured and not explicitly bypassed
    if (!bypassDedup && (isEmailConfigured() || isEmailTestMode())) {
      cleanupDedupCache();
      if (deduplicationCache.has(dedupKey)) {
        const lastSent = deduplicationCache.get(dedupKey);
        if (now - lastSent < DEDUP_WINDOW_MS) {
          return {
            success: true,
            deduped: true,
            tier: 'skipped-dedup',
            message: `Suppressed duplicate email for ${eventType} to ${maskEmail(normalizedTo)} within ${DEDUP_WINDOW_MS / 1000}s`
          };
        }
      }
      deduplicationCache.set(dedupKey, now);
    }

    const from = getEmailFrom();
    const apiKey = getResendApiKey();
    const testMode = isEmailTestMode();
    const providerType = getEmailProviderType();

    // Tier 1 & 2: Event generated & queued
    const eventRecord = {
      id: `email-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      to: normalizedTo,
      from,
      subject,
      html,
      text,
      eventType,
      entityId,
      tier: testMode ? 'delivered-mock' : 'queued',
      createdAt: new Date().toISOString()
    };

    // If running in test mode or test provider active, intercept safely
    if (testMode || providerType === 'test') {
      emailHistory.push(eventRecord);
      return {
        success: true,
        id: eventRecord.id,
        tier: 'delivered-mock',
        eventType,
        to: normalizedTo,
        subject
      };
    }

    // SMTP Provider delivery
    if (providerType === 'smtp') {
      try {
        const transporter = await getTransporter();
        if (!transporter) throw new Error('SMTP transporter initialization failed.');
        const info = await transporter.sendMail({
          from,
          to: normalizedTo,
          subject,
          html,
          text
        });
        eventRecord.id = info.messageId || eventRecord.id;
        eventRecord.tier = 'delivered-smtp';
        emailHistory.push(eventRecord);
        return {
          success: true,
          id: eventRecord.id,
          tier: 'delivered-smtp',
          eventType,
          to: normalizedTo
        };
      } catch (smtpErr) {
        eventRecord.tier = 'failed';
        eventRecord.error = smtpErr.message;
        emailHistory.push(eventRecord);
        return {
          success: false,
          tier: 'failed',
          error: `SMTP delivery failed: ${smtpErr.message}`
        };
      }
    }

    // Resend REST API delivery
    if (providerType === 'resend') {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from,
          to: [normalizedTo],
          subject,
          html,
          text
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const errorMsg = data.message || `Resend API returned HTTP ${response.status}`;
        eventRecord.tier = 'failed';
        eventRecord.error = errorMsg;
        emailHistory.push(eventRecord);
        return {
          success: false,
          tier: 'failed',
          error: errorMsg
        };
      }

      eventRecord.id = data.id || eventRecord.id;
      eventRecord.tier = 'accepted';
      emailHistory.push(eventRecord);

      return {
        success: true,
        id: data.id,
        tier: 'accepted',
        eventType,
        to: normalizedTo
      };
    }

    // Fallback: Provider unconfigured
    eventRecord.tier = 'blocked';
    eventRecord.error = 'Email provider not configured';
    emailHistory.push(eventRecord);
    return {
      success: false,
      tier: 'blocked',
      error: 'Email provider not configured. Configure RESEND_API_KEY or SMTP credentials in your environment.'
    };
  } catch (error) {
    return {
      success: false,
      tier: 'failed',
      error: error.message || 'Unknown email dispatch error'
    };
  }
}

// ==========================================
// Specialized Workflow Event Dispatchers
// ==========================================

/**
 * Event 1: Welcome / Registration Email (Candidate or Employer)
 */
export async function sendWelcomeEmail(user) {
  try {
    if (!user || !user.email) return null;
    const loginUrl = `${resolveFrontendBaseUrl()}/login`;
    const template = registrationWelcomeTemplate({
      name: user.name || 'there',
      role: user.role,
      loginUrl
    });

    return await sendTransactionalEmail({
      to: user.email,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'REGISTRATION_WELCOME',
      entityId: String(user._id || user.id || '')
    });
  } catch (err) {
    console.error('[EmailService] Error dispatching welcome email:', err.message);
    return null;
  }
}

/**
 * Event 2 & 3: Application Submission Notifications
 * - Notifies Employer of incoming applicant
 * - Confirms receipt to Candidate
 */
export async function sendApplicationSubmittedEmails({
  job,
  candidate,
  application,
  candidateUser
}) {
  const results = { employer: null, candidate: null };

  try {
    const baseUrl = resolveFrontendBaseUrl();
    const candidateName = candidate?.name || candidateUser?.name || 'A candidate';
    const jobTitle = job?.title || application?.jobSnapshot?.title || 'Engineering Role';
    const applicationId = String(application?._id || application?.id || '');

    // 1. Resolve and notify employer
    try {
      const employerUserId = job?.postedBy || job?.companyId;
      const employerUser = await resolveUserById(employerUserId);
      if (employerUser && employerUser.email) {
        const appUrl = `${baseUrl}/app/applications/${applicationId}`;
        const template = employerApplicationNotificationTemplate({
          employerName: employerUser.name || 'Hiring Team',
          candidateName,
          jobTitle,
          applicationUrl: appUrl
        });

        results.employer = await sendTransactionalEmail({
          to: employerUser.email,
          subject: template.subject,
          html: template.html,
          text: template.text,
          eventType: 'EMPLOYER_APPLICATION_RECEIVED',
          entityId: applicationId
        });
      }
    } catch (empErr) {
      console.error('[EmailService] Failed notifying employer of application:', empErr.message);
    }

    // 2. Resolve and confirm to candidate
    try {
      let candidateEmail = candidateUser?.email;
      if (!candidateEmail) {
        const candUser = await resolveUserById(application.candidateUserId);
        candidateEmail = candUser?.email;
      }

      if (candidateEmail) {
        const appUrl = `${baseUrl}/candidate/applications/${applicationId}`;
        const template = candidateApplicationConfirmationTemplate({
          candidateName,
          jobTitle,
          companyName: job?.companyName || 'Hirevoxa Client',
          applicationUrl: appUrl
        });

        results.candidate = await sendTransactionalEmail({
          to: candidateEmail,
          subject: template.subject,
          html: template.html,
          text: template.text,
          eventType: 'CANDIDATE_APPLICATION_CONFIRMATION',
          entityId: applicationId
        });
      }
    } catch (candErr) {
      console.error('[EmailService] Failed sending candidate confirmation:', candErr.message);
    }
  } catch (err) {
    console.error('[EmailService] Error dispatching application emails:', err.message);
  }

  return results;
}

/**
 * Event 4 & 5: Direct Message Notifications
 * - Notifies recipient when a counterparty sends a direct message
 */
export async function sendMessageNotificationEmail({
  sender,
  recipientId,
  message,
  conversationId
}) {
  try {
    if (!recipientId) return null;
    const recipientUser = await resolveUserById(recipientId);
    if (!recipientUser || !recipientUser.email) return null;

    const baseUrl = resolveFrontendBaseUrl();
    const isCandidateRecipient = recipientUser.role === 'candidate';
    const conversationUrl = `${baseUrl}/${isCandidateRecipient ? 'candidate' : 'app'}/messages`;

    const rawContent = message?.content || (typeof message === 'string' ? message : '');
    const snippet = rawContent.length > 80 ? `${rawContent.slice(0, 77)}...` : rawContent;
    const senderName = sender?.name || 'A team member';

    const template = messageReceivedNotificationTemplate({
      recipientName: recipientUser.name || 'Member',
      senderName,
      messageSnippet: snippet,
      conversationUrl,
      isCandidateRecipient
    });

    return await sendTransactionalEmail({
      to: recipientUser.email,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: isCandidateRecipient ? 'MESSAGE_RECEIVED_CANDIDATE' : 'MESSAGE_RECEIVED_EMPLOYER',
      entityId: String(message?._id || conversationId || '')
    });
  } catch (err) {
    console.error('[EmailService] Error dispatching message notification:', err.message);
    return null;
  }
}

/**
 * Event 6: Interview Invitation Email
 * - Notifies candidate that an interview has been scheduled
 */
export async function sendInterviewInvitationEmail({
  interview,
  candidate,
  job
}) {
  try {
    if (!interview) return null;
    const candidateUserId = interview.candidateId;
    let candidateEmail = null;
    let candidateName = interview.candidateName || candidate?.name;

    const candUser = await resolveUserById(candidateUserId);
    if (candUser && candUser.email) {
      candidateEmail = candUser.email;
      if (!candidateName) candidateName = candUser.name;
    }

    if (!candidateEmail && candidate?.userId) {
      const u = await resolveUserById(candidate.userId);
      if (u?.email) candidateEmail = u.email;
    }

    if (!candidateEmail) return null;

    const baseUrl = resolveFrontendBaseUrl();
    const interviewUrl = interview.applicationId
      ? `${baseUrl}/candidate/applications/${interview.applicationId}`
      : `${baseUrl}/candidate/jobs`;

    const proposedDateStr = interview.proposedDate instanceof Date
      ? interview.proposedDate.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
      : String(interview.proposedDate || 'Scheduled Date');

    const template = interviewInvitationTemplate({
      candidateName: candidateName || 'Candidate',
      jobTitle: interview.jobTitle || job?.title || 'Engineering Role',
      companyName: interview.interviewerName || 'Hiring Team',
      proposedDate: proposedDateStr,
      timeZone: interview.timeZone || 'EST',
      meetingLink: interview.meetingLink,
      interviewUrl
    });

    return await sendTransactionalEmail({
      to: candidateEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'INTERVIEW_INVITATION',
      entityId: String(interview._id || interview.id || '')
    });
  } catch (err) {
    console.error('[EmailService] Error dispatching interview invitation email:', err.message);
    return null;
  }
}

/**
 * Events 7, 8, 9: Interview Status Changes (Confirmed, Rescheduled, Cancelled)
 */
export async function sendInterviewStatusEmail({
  interview,
  actorRole = 'company',
  status,
  reason
}) {
  try {
    if (!interview || !status) return null;

    // Recipient is the counterparty
    const isCompanyActor = actorRole === 'company' || actorRole === 'admin';
    const recipientUserId = isCompanyActor ? interview.candidateId : (interview.companyId || interview.createdBy);

    const recipientUser = await resolveUserById(recipientUserId);
    if (!recipientUser || !recipientUser.email) return null;

    const baseUrl = resolveFrontendBaseUrl();
    const interviewUrl = isCompanyActor
      ? `${baseUrl}/candidate/jobs`
      : `${baseUrl}/app/interviews`;

    const proposedDateStr = interview.proposedDate instanceof Date
      ? interview.proposedDate.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
      : String(interview.proposedDate || '');

    const template = interviewStatusNotificationTemplate({
      recipientName: recipientUser.name || 'Member',
      counterpartyName: isCompanyActor ? (interview.interviewerName || 'Hiring Team') : (interview.candidateName || 'Candidate'),
      jobTitle: interview.jobTitle || 'Engineering Role',
      status,
      scheduledDate: proposedDateStr,
      timeZone: interview.timeZone || 'EST',
      meetingLink: interview.meetingLink,
      reason,
      interviewUrl
    });

    return await sendTransactionalEmail({
      to: recipientUser.email,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: `INTERVIEW_STATUS_${status.toUpperCase()}`,
      entityId: `${interview._id || interview.id || ''}:${status}`
    });
  } catch (err) {
    console.error('[EmailService] Error dispatching interview status email:', err.message);
    return null;
  }
}

/**
 * Event 10: Application Status Change Email (Shortlisted, Technical Assessment, Offer Extended, Rejected, Hired)
 */
export async function sendApplicationStatusEmail({
  application,
  job,
  newStatus,
  reason
}) {
  try {
    if (!application || !newStatus) return null;

    // Resolve candidate user email
    const candidateUser = await resolveUserById(application.candidateUserId);
    if (!candidateUser || !candidateUser.email) return null;

    const baseUrl = resolveFrontendBaseUrl();
    const applicationUrl = `${baseUrl}/candidate/applications/${application._id || application.id || ''}`;

    const template = applicationStatusChangeTemplate({
      candidateName: candidateUser.name || 'Candidate',
      jobTitle: job?.title || application.jobSnapshot?.title || 'Engineering Role',
      companyName: job?.companyName || 'Hiring Organization',
      newStatus,
      reason,
      applicationUrl
    });

    return await sendTransactionalEmail({
      to: candidateUser.email,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: `APPLICATION_STATUS_${newStatus.toUpperCase().replace(/\s+/g, '_')}`,
      entityId: `${application._id || application.id || ''}:${newStatus}`
    });
  } catch (err) {
    console.error('[EmailService] Error dispatching application status email:', err.message);
    return null;
  }
}

/**
 * Dispatches administrative invitation email with secure activation link.
 */
export async function sendAdminInvitationEmail({ email, role, inviteUrl, inviterEmail, expiresHours = 48, resend = false }) {
  try {
    const template = adminInvitationTemplate({
      email,
      role,
      inviteUrl,
      inviterEmail,
      expiresHours
    });

    return await sendTransactionalEmail({
      to: email,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: resend ? 'ADMIN_INVITATION_RESEND' : 'ADMIN_INVITATION',
      entityId: `${email}:${role}:${resend ? Date.now() : 'initial'}`,
      bypassDedup: Boolean(resend)
    });
  } catch (err) {
    console.error('[EmailService] Error dispatching admin invitation email:', err.message);
    return {
      success: false,
      tier: 'failed',
      error: err.message
    };
  }
}

/**
 * Dispatches password reset email with secure one-time reset link.
 */
export async function sendPasswordResetEmail({ email, name, resetUrl, expiresHours = 1 }) {
  try {
    const template = passwordResetTemplate({
      name,
      resetUrl,
      expiresHours
    });

    return await sendTransactionalEmail({
      to: email,
      subject: template.subject,
      html: template.html,
      text: template.text,
      eventType: 'PASSWORD_RESET',
      entityId: `${email}:${Date.now()}`
    });
  } catch (err) {
    console.error('[EmailService] Error dispatching password reset email:', err.message);
    return null;
  }
}



