/**
 * Hirevoxa Transactional Email Templates
 *
 * Professional, accessible, responsive templates matching Hirevoxa's
 * dark premium aesthetic with full plain-text fallbacks.
 */

function baseLayout({ title, previewText, contentHtml, ctaText, ctaUrl }) {
  const currentYear = new Date().getFullYear();

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { margin: 0; padding: 0; background-color: #0A0A0A; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F5F5F5; }
    .wrapper { width: 100%; table-layout: fixed; background-color: #0A0A0A; padding: 40px 0; }
    .main { background-color: #141414; margin: 0 auto; width: 100%; max-width: 600px; border: 1px solid #282828; border-radius: 12px; overflow: hidden; }
    .header { padding: 32px 32px 24px; border-bottom: 1px solid #222222; text-align: left; }
    .logo { font-size: 20px; font-weight: 800; letter-spacing: -0.5px; color: #FFFFFF; text-decoration: none; }
    .logo span { color: #10B981; }
    .tagline { font-size: 11px; color: #777777; text-transform: uppercase; letter-spacing: 1px; margin-top: 4px; }
    .content { padding: 32px; font-size: 14px; line-height: 1.6; color: #D4D4D4; }
    .content h1 { font-size: 20px; font-weight: 700; color: #FFFFFF; margin: 0 0 16px; letter-spacing: -0.3px; }
    .content p { margin: 0 0 16px; }
    .highlight-box { background-color: #1A1A1A; border: 1px solid #2A2A2A; border-radius: 8px; padding: 16px 20px; margin: 20px 0; }
    .highlight-label { font-size: 11px; text-transform: uppercase; color: #888888; font-weight: 600; letter-spacing: 0.5px; margin-bottom: 4px; }
    .highlight-val { font-size: 14px; color: #F5F5F5; font-weight: 500; }
    .cta-container { margin: 28px 0 12px; text-align: left; }
    .cta-btn { display: inline-block; background-color: #10B981; color: #0A0A0A !important; font-weight: 600; font-size: 13px; text-decoration: none; padding: 12px 24px; border-radius: 8px; }
    .footer { padding: 24px 32px; background-color: #0E0E0E; border-top: 1px solid #222222; font-size: 11px; color: #666666; text-align: center; line-height: 1.5; }
  </style>
</head>
<body>
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${previewText}</div>
  <table class="wrapper" role="presentation" cellpadding="0" cellspacing="0">
    <tr>
      <td align="center">
        <table class="main" role="presentation" cellpadding="0" cellspacing="0">
          <tr>
            <td class="header">
              <div class="logo">Hire<span>voxa</span></div>
              <div class="tagline">Engineering Talent, Amplified</div>
            </td>
          </tr>
          <tr>
            <td class="content">
              ${contentHtml}
              ${ctaText && ctaUrl ? `
              <div class="cta-container">
                <a href="${ctaUrl}" class="cta-btn" target="_blank">${ctaText} &rarr;</a>
              </div>` : ''}
            </td>
          </tr>
          <tr>
            <td class="footer">
              This is an automated notification from GitNexus.<br>
              &copy; ${currentYear} GitNexus Inc. Connecting verified engineering teams and elite Latin American talent.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return html;
}

// 1. Registration Welcome Template
export function registrationWelcomeTemplate({ name, role, loginUrl }) {
  const isCandidate = role === 'candidate';
  const subject = isCandidate
    ? 'Welcome to GitNexus — Complete Your LatAm Engineering Profile'
    : 'Welcome to GitNexus — Start Hiring Elite Latin American Talent';

  const previewText = isCandidate
    ? 'Your candidate profile is active. Showcase your tech stack and connect with top US companies.'
    : 'Your hiring workspace is ready. Publish requisitions and discover top engineers.';

  const contentHtml = `
    <h1>Welcome to GitNexus, ${name}!</h1>
    <p>Thank you for joining GitNexus. We bridge high-growth technology companies with verified, elite Latin American software engineers operating in North American timezones.</p>
    <div class="highlight-box">
      <div class="highlight-label">Account Role</div>
      <div class="highlight-val">${isCandidate ? 'Software Engineer / Candidate' : 'Hiring Organization / Employer'}</div>
    </div>
    <p>${isCandidate
      ? 'To maximize your visibility to top engineering teams, complete your skills profile, years of experience, and timezone preferences.'
      : 'Create and publish your first engineering requisition to receive matching, pre-assessed candidates within minutes.'}
    </p>
  `;

  const text = `Welcome to GitNexus, ${name}!

Thank you for joining GitNexus. We bridge high-growth technology companies with verified, elite Latin American software engineers operating in North American timezones.

Account Role: ${isCandidate ? 'Software Engineer / Candidate' : 'Hiring Organization / Employer'}

${isCandidate
  ? 'To maximize your visibility to top engineering teams, complete your skills profile, years of experience, and timezone preferences.'
  : 'Create and publish your first engineering requisition to receive matching, pre-assessed candidates within minutes.'}

Access your workspace: ${loginUrl}
`;

  return {
    subject,
    html: baseLayout({ title: subject, previewText, contentHtml, ctaText: 'Access Your Workspace', ctaUrl: loginUrl }),
    text
  };
}

// 2. Employer Application Notification Template
export function employerApplicationNotificationTemplate({ employerName, candidateName, jobTitle, applicationUrl }) {
  const subject = `New Application: ${candidateName} applied for ${jobTitle}`;
  const previewText = `${candidateName} has applied for your open requisition "${jobTitle}". Review their profile and resume.`;

  const contentHtml = `
    <h1>New Candidate Application Received</h1>
    <p>Hello ${employerName || 'Hiring Team'},</p>
    <p>A new candidate has submitted an application for your active requisition on Hirevoxa.</p>
    <div class="highlight-box">
      <div class="highlight-label">Requisition</div>
      <div class="highlight-val">${jobTitle}</div>
      <div class="highlight-label" style="margin-top: 10px;">Applicant</div>
      <div class="highlight-val">${candidateName}</div>
    </div>
    <p>You can review their verified skills, experience, submitted cover notes, and initiate direct conversation in your Application Inbox.</p>
  `;

  const text = `New Candidate Application Received

Hello ${employerName || 'Hiring Team'},

A new candidate has submitted an application for your active requisition on Hirevoxa:
- Requisition: ${jobTitle}
- Applicant: ${candidateName}

Review application: ${applicationUrl}
`;

  return {
    subject,
    html: baseLayout({ title: subject, previewText, contentHtml, ctaText: 'Review Application', ctaUrl: applicationUrl }),
    text
  };
}

// 3. Candidate Application Confirmation Template
export function candidateApplicationConfirmationTemplate({ candidateName, jobTitle, companyName, applicationUrl }) {
  const subject = `Application Received: ${jobTitle} at ${companyName}`;
  const previewText = `Your application for ${jobTitle} at ${companyName} has been submitted successfully.`;

  const contentHtml = `
    <h1>Application Submitted Successfully</h1>
    <p>Hello ${candidateName},</p>
    <p>Your application for <strong>${jobTitle}</strong> at <strong>${companyName}</strong> has been transmitted directly to their hiring team.</p>
    <div class="highlight-box">
      <div class="highlight-label">Role</div>
      <div class="highlight-val">${jobTitle}</div>
      <div class="highlight-label" style="margin-top: 10px;">Company</div>
      <div class="highlight-val">${companyName}</div>
      <div class="highlight-label" style="margin-top: 10px;">Status</div>
      <div class="highlight-val" style="color: #10B981;">Submitted</div>
    </div>
    <p>You can track application updates, interview requests, and message the hiring team directly through your Candidate Workspace.</p>
  `;

  const text = `Application Submitted Successfully

Hello ${candidateName},

Your application for ${jobTitle} at ${companyName} has been transmitted directly to their hiring team.
- Role: ${jobTitle}
- Company: ${companyName}
- Status: Submitted

Track your application: ${applicationUrl}
`;

  return {
    subject,
    html: baseLayout({ title: subject, previewText, contentHtml, ctaText: 'View Application Tracker', ctaUrl: applicationUrl }),
    text
  };
}

// 4. Message Received Notification Template
export function messageReceivedNotificationTemplate({ recipientName, senderName, messageSnippet, conversationUrl, isCandidateRecipient }) {
  const subject = `New Message from ${senderName} on GitNexus`;
  const previewText = `${senderName} sent you a message: "${messageSnippet}"`;

  const contentHtml = `
    <h1>New Direct Message</h1>
    <p>Hello ${recipientName},</p>
    <p>You have received a new message from <strong>${senderName}</strong> regarding your technical collaboration on GitNexus.</p>
    <div class="highlight-box">
      <div class="highlight-label">From</div>
      <div class="highlight-val">${senderName}</div>
      <div class="highlight-label" style="margin-top: 10px;">Message</div>
      <div class="highlight-val" style="font-style: italic;">"${messageSnippet}"</div>
    </div>
    <p>Click below to open your secure messaging thread and reply directly.</p>
  `;

  const text = `New Direct Message

Hello ${recipientName},

You have received a new message from ${senderName} on GitNexus:
"${messageSnippet}"

Open conversation and reply: ${conversationUrl}
`;

  return {
    subject,
    html: baseLayout({ title: subject, previewText, contentHtml, ctaText: 'Open Conversation', ctaUrl: conversationUrl }),
    text
  };
}

// 5. Interview Invitation Template
export function interviewInvitationTemplate({ candidateName, jobTitle, companyName, proposedDate, timeZone, meetingLink, interviewUrl }) {
  const subject = `Interview Invitation: ${jobTitle} with ${companyName}`;
  const previewText = `${companyName} has invited you to an interview for ${jobTitle} on ${proposedDate}.`;

  const contentHtml = `
    <h1>Interview Invitation</h1>
    <p>Hello ${candidateName},</p>
    <p><strong>${companyName}</strong> has invited you to a technical evaluation interview for the <strong>${jobTitle}</strong> position.</p>
    <div class="highlight-box">
      <div class="highlight-label">Position</div>
      <div class="highlight-val">${jobTitle}</div>
      <div class="highlight-label" style="margin-top: 10px;">Scheduled Date & Time</div>
      <div class="highlight-val">${proposedDate} (${timeZone || 'EST'})</div>
      ${meetingLink ? `
      <div class="highlight-label" style="margin-top: 10px;">Meeting Link</div>
      <div class="highlight-val"><a href="${meetingLink}" style="color: #10B981;">${meetingLink}</a></div>` : ''}
    </div>
    <p>Please log in to your candidate portal to confirm your attendance or coordinate scheduling adjustments with the hiring team.</p>
  `;

  const text = `Interview Invitation

Hello ${candidateName},

${companyName} has invited you to an interview for the ${jobTitle} position.
- Date & Time: ${proposedDate} (${timeZone || 'EST'})
${meetingLink ? `- Meeting Link: ${meetingLink}\n` : ''}
Confirm attendance: ${interviewUrl}
`;

  return {
    subject,
    html: baseLayout({ title: subject, previewText, contentHtml, ctaText: 'View & Confirm Interview', ctaUrl: interviewUrl }),
    text
  };
}

// 6. Interview Status Change Template (Confirmed / Rescheduled / Cancelled)
export function interviewStatusNotificationTemplate({ recipientName, counterpartyName, jobTitle, status, scheduledDate, timeZone, meetingLink, reason, interviewUrl }) {
  const statusLabels = {
    Confirmed: 'Interview Confirmed',
    Rescheduled: 'Interview Rescheduled',
    Cancelled: 'Interview Cancelled',
    Completed: 'Interview Completed'
  };

  const subject = `${statusLabels[status] || 'Interview Update'}: ${jobTitle}`;
  const previewText = `The interview status for ${jobTitle} has been updated to ${status}.`;

  const contentHtml = `
    <h1>${statusLabels[status] || 'Interview Update'}</h1>
    <p>Hello ${recipientName},</p>
    <p>The interview between you and <strong>${counterpartyName}</strong> for <strong>${jobTitle}</strong> has been updated.</p>
    <div class="highlight-box">
      <div class="highlight-label">New Status</div>
      <div class="highlight-val" style="color: ${status === 'Confirmed' ? '#10B981' : status === 'Cancelled' ? '#EF4444' : '#F59E0B'};">${status}</div>
      ${scheduledDate ? `
      <div class="highlight-label" style="margin-top: 10px;">Date & Time</div>
      <div class="highlight-val">${scheduledDate} (${timeZone || 'EST'})</div>` : ''}
      ${meetingLink && status !== 'Cancelled' ? `
      <div class="highlight-label" style="margin-top: 10px;">Meeting Link</div>
      <div class="highlight-val"><a href="${meetingLink}" style="color: #10B981;">${meetingLink}</a></div>` : ''}
      ${reason ? `
      <div class="highlight-label" style="margin-top: 10px;">Notes / Reason</div>
      <div class="highlight-val">${reason}</div>` : ''}
    </div>
    <p>View your full technical calendar and coordination details below.</p>
  `;

  const text = `${statusLabels[status] || 'Interview Update'}

Hello ${recipientName},

The interview for ${jobTitle} with ${counterpartyName} has been updated.
- Status: ${status}
${scheduledDate ? `- Date & Time: ${scheduledDate} (${timeZone || 'EST'})\n` : ''}
${meetingLink && status !== 'Cancelled' ? `- Meeting Link: ${meetingLink}\n` : ''}
${reason ? `- Notes: ${reason}\n` : ''}
View details: ${interviewUrl}
`;

  return {
    subject,
    html: baseLayout({ title: subject, previewText, contentHtml, ctaText: 'View Interview Details', ctaUrl: interviewUrl }),
    text
  };
}

// 7. Application Status Change Template
export function applicationStatusChangeTemplate({ candidateName, jobTitle, companyName, newStatus, reason, applicationUrl }) {
  const subject = `Application Update: ${jobTitle} at ${companyName} (${newStatus})`;
  const previewText = `Your application for ${jobTitle} has moved to "${newStatus}".`;

  const contentHtml = `
    <h1>Application Status Update</h1>
    <p>Hello ${candidateName},</p>
    <p>The hiring team at <strong>${companyName}</strong> has updated the status of your application for <strong>${jobTitle}</strong>.</p>
    <div class="highlight-box">
      <div class="highlight-label">Role</div>
      <div class="highlight-val">${jobTitle}</div>
      <div class="highlight-label" style="margin-top: 10px;">Organization</div>
      <div class="highlight-val">${companyName}</div>
      <div class="highlight-label" style="margin-top: 10px;">New Status</div>
      <div class="highlight-val" style="color: #10B981; font-size: 16px;">${newStatus}</div>
      ${reason ? `
      <div class="highlight-label" style="margin-top: 10px;">Hiring Team Feedback</div>
      <div class="highlight-val">${reason}</div>` : ''}
    </div>
    <p>Log in to your Candidate Workspace to check next steps and communicate with the recruiter.</p>
  `;

  const text = `Application Status Update

Hello ${candidateName},

The hiring team at ${companyName} has updated the status of your application for ${jobTitle}.
- Role: ${jobTitle}
- Company: ${companyName}
- Status: ${newStatus}
${reason ? `- Feedback: ${reason}\n` : ''}
Check your application: ${applicationUrl}
`;

  return {
    subject,
    html: baseLayout({ title: subject, previewText, contentHtml, ctaText: 'Check Next Steps', ctaUrl: applicationUrl }),
    text
  };
}

/**
 * Team Management Admin Invitation Email Template
 */
export function adminInvitationTemplate({ email, role, inviteUrl, inviterEmail, expiresHours = 48 }) {
  const subject = `[Action Required] You have been invited to join GitNexus Administration`;
  const previewText = `You have been granted ${role} administrative access to GitNexus.`;

  const roleAuthorities = {
    operations_admin: 'Manage Candidates, Employers, Job Moderation, Application Pipelines, and Support Operations.',
    recruiter: 'Talent Directory search, Candidate profiles, Application review, and Interview oversight.',
    support_admin: 'Support Helpdesk management, User account assistance, and dispute resolution.',
    analyst: 'Read-only Operational Analytics, Email delivery monitoring, and Report exports.',
    super_admin: 'Full platform governance, team management, security settings, and Approval Center.'
  };

  const authorizedScope = roleAuthorities[role] || 'Standard operations within assigned role permissions.';

  const contentHtml = `
    <h1 style="color: #F8FAFC; font-size: 22px; font-weight: 700; margin: 0 0 16px;">Administrative Access Granted</h1>
    <p style="color: #94A3B8; font-size: 14px; line-height: 1.6; margin: 0 0 16px;">
      Hello,<br/><br/>
      You have been invited by the platform owner (<strong>${inviterEmail || 'Platform Owner'}</strong>) to join the GitNexus operations team as a <strong style="color: #38BDF8;">${role}</strong>.
    </p>

    <div style="background-color: #0F172A; border: 1px solid #1E293B; border-radius: 8px; padding: 16px; margin: 0 0 20px;">
      <p style="color: #94A3B8; font-size: 13px; margin: 0 0 8px;"><strong>Assigned Role:</strong> <span style="color: #F8FAFC;">${role}</span></p>
      <p style="color: #94A3B8; font-size: 13px; margin: 0 0 8px;"><strong>Authorized Scope:</strong> <span style="color: #38BDF8;">${authorizedScope}</span></p>
      <p style="color: #94A3B8; font-size: 13px; margin: 0 0 8px;"><strong>Account Email:</strong> <span style="color: #F8FAFC;">${email}</span></p>
      <p style="color: #94A3B8; font-size: 13px; margin: 0;"><strong>Link Expiration:</strong> <span style="color: #F8FAFC;">${expiresHours} hours</span></p>
    </div>

    <div style="background-color: #1E1B4B; border: 1px solid #3730A3; border-radius: 8px; padding: 14px; margin: 0 0 20px;">
      <h3 style="color: #C7D2FE; font-size: 13px; font-weight: 600; margin: 0 0 6px;">Governance & Security Policy Notice</h3>
      <ul style="color: #A5B4FC; font-size: 12px; line-height: 1.6; margin: 0; padding-left: 18px;">
        <li><strong>Least-Privilege RBAC:</strong> Your access is strictly limited to your assigned role.</li>
        <li><strong>Approval Required:</strong> Any exceptional operations outside your permissions require explicit Super Admin approval via the Approval Center.</li>
        <li><strong>Complete Monitoring:</strong> All administrative actions, data views, and mutations are permanently recorded in the append-only audit trail.</li>
      </ul>
    </div>

    <p style="color: #94A3B8; font-size: 13px; line-height: 1.6; margin: 0 0 24px;">
      Please click below to activate your administrative account and set your confidential password. This cryptographic invitation link is single-use and time-limited.
    </p>
  `;

  const text = `
Administrative Access Granted — GitNexus Operations

Hello,

You have been invited by the platform owner (${inviterEmail || 'Platform Owner'}) to join the GitNexus operations team.
- Assigned Role: ${role}
- Authorized Scope: ${authorizedScope}
- Account Email: ${email}
- Link Expiration: ${expiresHours} hours

GOVERNANCE & SECURITY POLICY:
1. Least-Privilege RBAC: Access is strictly limited to your assigned role.
2. Super Admin Approval: Exceptional actions outside your scope require explicit owner approval via the Approval Center.
3. Complete Monitoring: All administrative actions are permanently recorded in the append-only audit log.

Activate your account and set your password:
${inviteUrl}
`;

  return {
    subject,
    html: baseLayout({ title: subject, previewText, contentHtml, ctaText: 'Accept Invitation & Set Password', ctaUrl: inviteUrl }),
    text
  };
}

export function passwordResetTemplate({ name, resetUrl, expiresHours = 1 }) {
  const contentHtml = `
    <h1>Reset Your GitNexus Password</h1>
    <p>Hello${name ? ` ${name}` : ''},</p>
    <p>We received a request to reset the password for your GitNexus account. Click the button below to choose a new, secure password.</p>
    
    <div class="highlight-box">
      <div class="highlight-label">Security Notice</div>
      <div class="highlight-val">This password reset link is valid for <strong>${expiresHours} hour</strong> and can only be used once. If you did not make this request, you can safely ignore this email; your password will remain unchanged.</div>
    </div>

    <div class="cta-container">
      <a href="${resetUrl}" class="cta-btn">Reset Password</a>
    </div>

    <p style="font-size: 12px; color: #888888; margin-top: 24px;">
      If the button above does not work, copy and paste this URL into your browser:<br>
      <span style="color: #10B981; word-break: break-all;">${resetUrl}</span>
    </p>
  `;

  return {
    subject: 'Reset your GitNexus password',
    html: baseLayout({
      title: 'Reset your GitNexus password',
      previewText: 'Password reset request for your GitNexus account',
      contentHtml,
      ctaText: 'Reset Password',
      ctaUrl: resetUrl
    }),
    text: `Reset Your GitNexus Password\n\nHello${name ? ` ${name}` : ''},\n\nWe received a request to reset the password for your GitNexus account. Click or copy the following link to choose a new password:\n${resetUrl}\n\nThis link is valid for ${expiresHours} hour. If you did not make this request, you can safely ignore this email.\n\n— GitNexus Security`
  };
}



