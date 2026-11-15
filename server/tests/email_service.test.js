import test, { describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  maskEmail,
  resolveFrontendBaseUrl,
  getEmailFrom,
  isEmailTestMode
} from '../src/config/email.js';

import {
  registrationWelcomeTemplate,
  employerApplicationNotificationTemplate,
  candidateApplicationConfirmationTemplate,
  messageReceivedNotificationTemplate,
  interviewInvitationTemplate,
  interviewStatusNotificationTemplate,
  applicationStatusChangeTemplate
} from '../src/services/emailTemplates.js';

import {
  sendTransactionalEmail,
  getEmailHistory,
  clearEmailHistory,
  sendWelcomeEmail,
  sendApplicationSubmittedEmails,
  sendMessageNotificationEmail,
  sendInterviewInvitationEmail,
  sendInterviewStatusEmail,
  sendApplicationStatusEmail
} from '../src/services/emailService.js';

import { inMemoryStore } from '../src/services/inMemoryStore.js';

describe('Hirevoxa Transactional Email Service & Template Engine Suite', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearEmailHistory();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    clearEmailHistory();
  });

  // ==============================================================
  // 1. CONFIGURATION, ENVIRONMENT ISOLATION & MASKING
  // ==============================================================
  describe('Email Configuration & Masking Security', () => {
    test('1a. maskEmail safely redacts email addresses for logs', () => {
      assert.equal(maskEmail('carlos@example.com'), 'c****s@example.com');
      assert.equal(maskEmail('al@dev.co'), 'a*@dev.co');
      assert.equal(maskEmail(''), 'unknown');
      assert.equal(maskEmail(null), 'unknown');
      assert.equal(maskEmail('invalid-string'), 'invalid-email');
    });

    test('1b. resolveFrontendBaseUrl resolves environments deterministically', () => {
      // Local development
      delete process.env.CLIENT_URL;
      delete process.env.NODE_ENV;
      delete process.env.VERCEL_ENV;
      assert.equal(resolveFrontendBaseUrl(), 'http://localhost:5173');

      // Production environment
      process.env.NODE_ENV = 'production';
      delete process.env.VERCEL_ENV;
      assert.equal(resolveFrontendBaseUrl(), 'https://hirevoxa.vercel.app');

      // Preview environment
      process.env.NODE_ENV = 'production';
      process.env.VERCEL_ENV = 'preview';
      const previewUrl = resolveFrontendBaseUrl();
      assert.ok(previewUrl.includes('hirevoxa-git-verify-final-pre-produ') || previewUrl.includes('vercel.app'));

      // Explicit CLIENT_URL override
      process.env.CLIENT_URL = 'https://custom-portal.hirevoxa.com/';
      assert.equal(resolveFrontendBaseUrl(), 'https://custom-portal.hirevoxa.com');
    });

    test('1c. getEmailFrom preserves environment isolation', () => {
      delete process.env.EMAIL_FROM;
      process.env.NODE_ENV = 'production';
      delete process.env.VERCEL_ENV;
      assert.equal(getEmailFrom(), 'Hirevoxa <notifications@hirevoxa.com>');

      process.env.VERCEL_ENV = 'preview';
      assert.equal(getEmailFrom(), 'Hirevoxa <onboarding@resend.dev>');
    });
  });

  // ==============================================================
  // 2. TEMPLATE ENGINE (ALL 10 EVENTS)
  // ==============================================================
  describe('Authoritative Templates Generation (All 10 Events)', () => {
    test('2a. Event 1: Welcome template for candidate and employer', () => {
      const candidateTpl = registrationWelcomeTemplate({
        name: 'Sofia Albarracin',
        role: 'candidate',
        loginUrl: 'https://hirevoxa.vercel.app/login'
      });
      assert.ok(candidateTpl.subject.includes('Complete Your LatAm Engineering Profile'));
      assert.ok(candidateTpl.html.includes('Sofia Albarracin'));
      assert.ok(candidateTpl.html.includes('Software Engineer / Candidate'));
      assert.ok(candidateTpl.text.includes('https://hirevoxa.vercel.app/login'));

      const employerTpl = registrationWelcomeTemplate({
        name: 'Acme hiring lead',
        role: 'company',
        loginUrl: 'https://hirevoxa.vercel.app/login'
      });
      assert.ok(employerTpl.subject.includes('Start Hiring Elite Latin American Talent'));
      assert.ok(employerTpl.html.includes('Hiring Organization / Employer'));
    });

    test('2b. Event 2: Employer application notification template', () => {
      const tpl = employerApplicationNotificationTemplate({
        employerName: 'Sarah Jenkins',
        candidateName: 'Mateo Morales',
        jobTitle: 'Senior Full Stack Engineer',
        applicationUrl: 'https://hirevoxa.vercel.app/app/applications/app_123'
      });
      assert.equal(tpl.subject, 'New Application: Mateo Morales applied for Senior Full Stack Engineer');
      assert.ok(tpl.html.includes('Mateo Morales'));
      assert.ok(tpl.html.includes('Senior Full Stack Engineer'));
      assert.ok(tpl.text.includes('https://hirevoxa.vercel.app/app/applications/app_123'));
    });

    test('2c. Event 3: Candidate application confirmation template', () => {
      const tpl = candidateApplicationConfirmationTemplate({
        candidateName: 'Mateo Morales',
        jobTitle: 'Staff Backend Architect',
        companyName: 'CloudScale Labs',
        applicationUrl: 'https://hirevoxa.vercel.app/candidate/applications/app_123'
      });
      assert.equal(tpl.subject, 'Application Received: Staff Backend Architect at CloudScale Labs');
      assert.ok(tpl.html.includes('CloudScale Labs'));
      assert.ok(tpl.html.includes('Submitted'));
    });

    test('2d. Event 4 & 5: Message notification template', () => {
      const tpl = messageReceivedNotificationTemplate({
        recipientName: 'Carlos Gomez',
        senderName: 'Elena Rostova',
        messageSnippet: 'We would love to coordinate a technical session regarding your React experience.',
        conversationUrl: 'https://hirevoxa.vercel.app/candidate/messages',
        isCandidateRecipient: true
      });
      assert.match(tpl.subject, /^New Message from Elena Rostova on (GitNexus|Hirevoxa)$/);
      assert.ok(tpl.html.includes('Elena Rostova'));
      assert.ok(tpl.html.includes('technical session regarding your React experience'));
      assert.ok(tpl.text.includes('https://hirevoxa.vercel.app/candidate/messages'));
    });

    test('2e. Event 6: Interview invitation template', () => {
      const tpl = interviewInvitationTemplate({
        candidateName: 'Camila Rossi',
        jobTitle: 'Lead Mobile Engineer',
        companyName: 'Fintech Spark',
        proposedDate: 'Nov 12, 2026 at 2:00 PM',
        timeZone: 'EST',
        meetingLink: 'https://meet.google.com/xyz-abc-def',
        interviewUrl: 'https://hirevoxa.vercel.app/candidate/applications/app_999'
      });
      assert.equal(tpl.subject, 'Interview Invitation: Lead Mobile Engineer with Fintech Spark');
      assert.ok(tpl.html.includes('Nov 12, 2026 at 2:00 PM'));
      assert.ok(tpl.html.includes('https://meet.google.com/xyz-abc-def'));
    });

    test('2f. Event 7, 8, 9: Interview status updates (Confirmed, Rescheduled, Cancelled)', () => {
      const confirmedTpl = interviewStatusNotificationTemplate({
        recipientName: 'Camila Rossi',
        counterpartyName: 'Fintech Spark',
        jobTitle: 'Lead Mobile Engineer',
        status: 'Confirmed',
        scheduledDate: 'Nov 12, 2026 at 2:00 PM',
        timeZone: 'EST',
        interviewUrl: 'https://hirevoxa.vercel.app/candidate/interviews'
      });
      assert.ok(confirmedTpl.subject.includes('Interview Confirmed'));

      const rescheduledTpl = interviewStatusNotificationTemplate({
        recipientName: 'Fintech Spark',
        counterpartyName: 'Camila Rossi',
        jobTitle: 'Lead Mobile Engineer',
        status: 'Rescheduled',
        scheduledDate: 'Nov 14, 2026 at 4:00 PM',
        timeZone: 'EST',
        reason: 'Candidate requested later slot due to client meeting',
        interviewUrl: 'https://hirevoxa.vercel.app/app/interviews'
      });
      assert.ok(rescheduledTpl.subject.includes('Interview Rescheduled'));
      assert.ok(rescheduledTpl.html.includes('Candidate requested later slot'));

      const cancelledTpl = interviewStatusNotificationTemplate({
        recipientName: 'Camila Rossi',
        counterpartyName: 'Fintech Spark',
        jobTitle: 'Lead Mobile Engineer',
        status: 'Cancelled',
        reason: 'Position filled internally',
        interviewUrl: 'https://hirevoxa.vercel.app/candidate/interviews'
      });
      assert.ok(cancelledTpl.subject.includes('Interview Cancelled'));
      assert.ok(cancelledTpl.html.includes('Position filled internally'));
    });

    test('2g. Event 10: Application status change template', () => {
      const tpl = applicationStatusChangeTemplate({
        candidateName: 'Diego Lopez',
        jobTitle: 'Senior Cloud DevOps',
        companyName: 'Apex Data Inc',
        newStatus: 'Offer Extended',
        reason: 'Exceptional system architecture presentation during loop',
        applicationUrl: 'https://hirevoxa.vercel.app/candidate/applications/app_777'
      });
      assert.equal(tpl.subject, 'Application Update: Senior Cloud DevOps at Apex Data Inc (Offer Extended)');
      assert.ok(tpl.html.includes('Offer Extended'));
      assert.ok(tpl.html.includes('Exceptional system architecture'));
    });
  });

  // ==============================================================
  // 3. DISPATCHER & DELIVERY TIERS & DEDUPLICATION
  // ==============================================================
  describe('Dispatcher, Delivery Tiers & Deduplication Guard', () => {
    test('3a. Test mode captures email without live network call (tier: delivered-mock)', async () => {
      process.env.EMAIL_TEST_MODE = 'true';

      const result = await sendTransactionalEmail({
        to: 'candidate.qa@hirevoxa.test',
        subject: 'QA Test Run',
        html: '<p>Test email payload</p>',
        text: 'Test email payload',
        eventType: 'TEST_EVENT',
        entityId: 'test-entity-01'
      });

      assert.equal(result.success, true);
      assert.equal(result.tier, 'delivered-mock');
      assert.ok(result.id.startsWith('email-'));

      const history = getEmailHistory();
      assert.equal(history.length, 1);
      assert.equal(history[0].to, 'candidate.qa@hirevoxa.test');
      assert.equal(history[0].eventType, 'TEST_EVENT');
    });

    test('3b. Deduplication guard prevents rapid duplicate emails within 15s', async () => {
      process.env.EMAIL_TEST_MODE = 'true';

      const firstSend = await sendTransactionalEmail({
        to: 'candidate.dedup@hirevoxa.test',
        subject: 'Double Click Test',
        html: '<p>Body</p>',
        text: 'Body',
        eventType: 'DOUBLE_CLICK_EVENT',
        entityId: 'entity-rapid-99'
      });
      assert.equal(firstSend.success, true);
      assert.equal(firstSend.tier, 'delivered-mock');

      // Immediate duplicate send
      const secondSend = await sendTransactionalEmail({
        to: 'candidate.dedup@hirevoxa.test',
        subject: 'Double Click Test',
        html: '<p>Body</p>',
        text: 'Body',
        eventType: 'DOUBLE_CLICK_EVENT',
        entityId: 'entity-rapid-99'
      });
      assert.equal(secondSend.success, true);
      assert.equal(secondSend.deduped, true);
      assert.equal(secondSend.tier, 'skipped-dedup');

      // Distinct entity is NOT blocked
      const differentEntity = await sendTransactionalEmail({
        to: 'candidate.dedup@hirevoxa.test',
        subject: 'Double Click Test',
        html: '<p>Body</p>',
        text: 'Body',
        eventType: 'DOUBLE_CLICK_EVENT',
        entityId: 'entity-different-100'
      });
      assert.equal(differentEntity.success, true);
      assert.equal(differentEntity.tier, 'delivered-mock');
    });

    test('3c. Live mode mocked fetch accepts Resend response (tier: accepted)', async () => {
      process.env.EMAIL_TEST_MODE = 'false';
      process.env.NODE_ENV = 'production';
      process.env.RESEND_API_KEY = 're_test_mock_secret_key_123';

      global.fetch = async (url, options) => {
        assert.equal(url, 'https://api.resend.com/emails');
        assert.equal(options.headers['Authorization'], 'Bearer re_test_mock_secret_key_123');
        const parsedBody = JSON.parse(options.body);
        assert.deepEqual(parsedBody.to, ['verified.candidate@hirevoxa.test']);
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'resend_msg_abc123' })
        };
      };

      const result = await sendTransactionalEmail({
        to: 'verified.candidate@hirevoxa.test',
        subject: 'Real World Provider Dispatch',
        html: '<p>Hello from Resend mock</p>',
        text: 'Hello from Resend mock',
        eventType: 'LIVE_DISPATCH_TEST',
        entityId: 'live-entity-1'
      });

      assert.equal(result.success, true);
      assert.equal(result.tier, 'accepted');
      assert.equal(result.id, 'resend_msg_abc123');
    });

    test('3d. Fail-safe handling: Resend 422 error does not throw exception', async () => {
      process.env.EMAIL_TEST_MODE = 'false';
      process.env.NODE_ENV = 'production';
      process.env.RESEND_API_KEY = 're_test_mock_secret_key_123';

      global.fetch = async () => ({
        ok: false,
        status: 422,
        json: async () => ({
          statusCode: 422,
          message: 'The recipient domain does not have MX records configured.'
        })
      });

      const result = await sendTransactionalEmail({
        to: 'bad.domain@nonexistent.tld',
        subject: 'Error Handling Test',
        html: '<p>Test</p>',
        text: 'Test',
        eventType: 'ERROR_DISPATCH_TEST',
        entityId: 'err-entity-1'
      });

      assert.equal(result.success, false);
      assert.equal(result.tier, 'failed');
      assert.ok(result.error.includes('MX records'));
    });

    test('3e. Fail-safe handling: Network exception does not throw unhandled exception', async () => {
      process.env.EMAIL_TEST_MODE = 'false';
      process.env.NODE_ENV = 'production';
      process.env.RESEND_API_KEY = 're_test_mock_secret_key_123';

      global.fetch = async () => {
        throw new Error('EAI_AGAIN DNS resolution failed on api.resend.com');
      };

      const result = await sendTransactionalEmail({
        to: 'candidate.network@hirevoxa.test',
        subject: 'Network Exception Test',
        html: '<p>Test</p>',
        text: 'Test',
        eventType: 'NETWORK_EXCEPTION_TEST',
        entityId: 'net-entity-1'
      });

      assert.equal(result.success, false);
      assert.equal(result.tier, 'failed');
      assert.ok(result.error.includes('DNS resolution failed'));
    });
  });

  // ==============================================================
  // 4. SPECIALIZED WORKFLOW DISPATCHERS INTEGRATION
  // ==============================================================
  describe('Specialized Workflow Event Dispatchers', () => {
    beforeEach(() => {
      process.env.EMAIL_TEST_MODE = 'true';
    });

    test('4a. sendWelcomeEmail sends welcome notification to registered user', async () => {
      const user = {
        _id: 'usr-test-welcome-1',
        name: 'Ana Silva',
        email: 'ana.silva@hirevoxa.test',
        role: 'candidate'
      };

      const res = await sendWelcomeEmail(user);
      assert.equal(res.success, true);
      assert.equal(res.eventType, 'REGISTRATION_WELCOME');
      assert.equal(res.to, 'ana.silva@hirevoxa.test');

      const history = getEmailHistory();
      assert.equal(history.length, 1);
      assert.ok(history[0].subject.includes('Complete Your LatAm Engineering Profile'));
    });

    test('4b. sendApplicationSubmittedEmails notifies both employer and candidate', async () => {
      // Set up in-memory user for employer
      inMemoryStore.users = [
        {
          _id: 'emp-user-123',
          name: 'David Executive',
          email: 'david.executive@techcorp.test',
          role: 'company'
        }
      ];

      const job = {
        _id: 'job-app-test',
        title: 'Senior DevOps Architect',
        companyName: 'TechCorp International',
        postedBy: 'emp-user-123',
        companyId: 'emp-user-123'
      };

      const candidate = {
        _id: 'cand-profile-456',
        name: 'Lucas Ferreira',
        userId: 'usr-candidate-456'
      };

      const application = {
        _id: 'app-record-789',
        jobId: 'job-app-test',
        candidateUserId: 'usr-candidate-456'
      };

      const candidateUser = {
        id: 'usr-candidate-456',
        name: 'Lucas Ferreira',
        email: 'lucas.ferreira@latamdev.test',
        role: 'candidate'
      };

      const res = await sendApplicationSubmittedEmails({
        job,
        candidate,
        application,
        candidateUser
      });

      assert.ok(res.employer);
      assert.equal(res.employer.success, true);
      assert.equal(res.employer.to, 'david.executive@techcorp.test');

      assert.ok(res.candidate);
      assert.equal(res.candidate.success, true);
      assert.equal(res.candidate.to, 'lucas.ferreira@latamdev.test');

      const history = getEmailHistory();
      assert.equal(history.length, 2);
    });

    test('4c. sendMessageNotificationEmail notifies counterparty of direct message', async () => {
      inMemoryStore.users = [
        {
          _id: 'recipient-usr-888',
          name: 'Mariana Duarte',
          email: 'mariana.duarte@eng.test',
          role: 'candidate'
        }
      ];

      const sender = {
        id: 'sender-usr-111',
        name: 'Tech Recruiter',
        role: 'company'
      };

      const message = {
        _id: 'msg-001',
        content: 'Hi Mariana, we enjoyed your GitHub portfolio. Can you talk on Thursday?'
      };

      const res = await sendMessageNotificationEmail({
        sender,
        recipientId: 'recipient-usr-888',
        message,
        conversationId: 'conv-recruiter-mariana'
      });

      assert.equal(res.success, true);
      assert.equal(res.to, 'mariana.duarte@eng.test');
      assert.equal(res.eventType, 'MESSAGE_RECEIVED_CANDIDATE');

      const history = getEmailHistory();
      assert.equal(history.length, 1);
      assert.ok(history[0].html.includes('Mariana Duarte'));
      assert.ok(history[0].html.includes('Can you talk on Thursday?'));
    });

    test('4d. sendInterviewInvitationEmail dispatches invitation with date & time', async () => {
      inMemoryStore.users = [
        {
          _id: 'usr-cand-interviewee',
          name: 'Gabriel Santos',
          email: 'gabriel.santos@latam-engineers.test',
          role: 'candidate'
        }
      ];

      const interview = {
        _id: 'interview-inv-1',
        candidateId: 'usr-cand-interviewee',
        candidateName: 'Gabriel Santos',
        jobTitle: 'Senior Rust Engineer',
        interviewerName: 'Apex Systems',
        proposedDate: new Date('2026-11-20T18:00:00Z'),
        timeZone: 'UTC',
        meetingLink: 'https://meet.jit.si/hirevoxa-rust-session',
        applicationId: 'app-rust-1'
      };

      const res = await sendInterviewInvitationEmail({ interview });
      assert.equal(res.success, true);
      assert.equal(res.to, 'gabriel.santos@latam-engineers.test');
      assert.equal(res.eventType, 'INTERVIEW_INVITATION');

      const history = getEmailHistory();
      assert.equal(history.length, 1);
      assert.ok(history[0].html.includes('Senior Rust Engineer'));
      assert.ok(history[0].html.includes('https://meet.jit.si/hirevoxa-rust-session'));
    });

    test('4e. sendInterviewStatusEmail dispatches confirmed, rescheduled and cancelled', async () => {
      inMemoryStore.users = [
        {
          _id: 'usr-cand-interviewee',
          name: 'Gabriel Santos',
          email: 'gabriel.santos@latam-engineers.test',
          role: 'candidate'
        }
      ];

      const interview = {
        _id: 'interview-inv-1',
        candidateId: 'usr-cand-interviewee',
        interviewerName: 'Apex Systems',
        jobTitle: 'Senior Rust Engineer',
        proposedDate: new Date('2026-11-20T18:00:00Z')
      };

      const confirmedRes = await sendInterviewStatusEmail({
        interview,
        actorRole: 'company',
        status: 'Confirmed'
      });
      assert.equal(confirmedRes.success, true);
      assert.equal(confirmedRes.eventType, 'INTERVIEW_STATUS_CONFIRMED');

      const rescheduledRes = await sendInterviewStatusEmail({
        interview,
        actorRole: 'company',
        status: 'Rescheduled',
        reason: 'Shifted by 1 hour'
      });
      assert.equal(rescheduledRes.success, true);
      assert.equal(rescheduledRes.eventType, 'INTERVIEW_STATUS_RESCHEDULED');

      const cancelledRes = await sendInterviewStatusEmail({
        interview,
        actorRole: 'company',
        status: 'Cancelled',
        reason: 'Role on hold'
      });
      assert.equal(cancelledRes.success, true);
      assert.equal(cancelledRes.eventType, 'INTERVIEW_STATUS_CANCELLED');
    });

    test('4f. sendApplicationStatusEmail dispatches status change with feedback', async () => {
      inMemoryStore.users = [
        {
          _id: 'usr-cand-status',
          name: 'Valeria Ramos',
          email: 'valeria.ramos@latam.dev',
          role: 'candidate'
        }
      ];

      const application = {
        _id: 'app-valeria-001',
        candidateUserId: 'usr-cand-status',
        jobSnapshot: { title: 'Staff Data Platform Engineer' }
      };

      const job = {
        title: 'Staff Data Platform Engineer',
        companyName: 'FinScale Solutions'
      };

      const res = await sendApplicationStatusEmail({
        application,
        job,
        newStatus: 'Offer Extended',
        reason: 'Selected as top candidate among 45 applicants.'
      });

      assert.equal(res.success, true);
      assert.equal(res.to, 'valeria.ramos@latam.dev');
      assert.equal(res.eventType, 'APPLICATION_STATUS_OFFER_EXTENDED');

      const history = getEmailHistory();
      assert.equal(history.length, 1);
      assert.ok(history[0].html.includes('Offer Extended'));
      assert.ok(history[0].html.includes('Selected as top candidate'));
    });
  });
});

