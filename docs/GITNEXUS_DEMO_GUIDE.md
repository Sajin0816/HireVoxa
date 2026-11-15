# GitNexus — Executive Demonstration & Investor Walkthrough Guide

**Document Version:** 1.0.0  
**Classification:** Confidential — Investor & Technology Partner Review  
**Target Environment:** Isolated QA Database (`hirevoxa_qa`)  
**Platform Version:** GitNexus Enterprise 2026  

---

## 1. Executive Summary & Value Proposition

GitNexus (formerly Hirevoxa) is an enterprise talent marketplace engineered to bridge the severe shortage of high-tier North American software engineering talent by connecting US companies with pre-screened, English-fluent, top 1% Latin American engineers operating in North American time zones.

Unlike generic freelance aggregators, GitNexus delivers:
- **Pre-vetted Technical Excellence:** Rigorously assessed distributed systems, full-stack, AI/MLOps, and security architects.
- **Time Zone Alignment:** Engineers operating across UTC-5 to UTC-3 with minimum 5 hours overlap with US Pacific and Eastern business hours.
- **Owner-Governed Enterprise RBAC:** High-security administrative hierarchy with single Super Admin governance, cryptographic approval workflows, and immutable audit trails.
- **Institutional Compliance:** Automated cross-border payment records, SOC2-ready session revocation, NoSQL operator protection, and distributed rate limiting.

---

## 2. Platform Architecture & Security Invariants

| Layer | Implementation | Security / Quality Invariant |
| :--- | :--- | :--- |
| **Authentication & Tokens** | JWT with `tokenVersion` session revocation | Real-time session invalidation on password change or explicit revocation across serverless edges. |
| **Abuse Protection** | MongoDB-backed `RateLimitAttempt` with TTL | Multi-instance rate limiting for auth, registration, and password recovery endpoints. |
| **Database Isolation** | Fail-Closed `hirevoxa_qa` isolation | Hardened separation preventing any demo or test execution against production database `hirevoxa`. |
| **Injection Defense** | Middleware-level recursive sanitization | Automatic stripping of MongoDB operator injection vectors (`$gt`, `$where`, `$ne`, etc.) from all requests. |
| **Auditing & Governance** | Multi-tenant audit logging | Comprehensive timestamped audit records for all admin, job moderation, company verification, and permission actions. |

---

## 3. Demonstration Personas & Portals

### Persona 1: Platform Owner & Super Admin (`/admin`)
- **Authority:** Sole Super Admin with complete platform visibility and governance.
- **Key Capabilities Shown:**
  - Executive Platform Overview: Total verified talent, active job requisitions, platform revenue, and live application volume.
  - Team & Role Delegations: Granular assignment of Operations Admin, Recruiter, Support Admin, and Compliance Analyst roles without granting Super Admin elevation.
  - Approval Queue: Reviewing and approving elevated administrative requests and company verifications.
  - Audit Trail: Immutable chronological activity log across all administrators.
  - Support Desk: Ticketing queue for resolving candidate and employer inquiries.

### Persona 2: Hiring Employer / VP of Engineering (`/app`)
- **Enterprise Profile:** Marcus Vance, VP of Engineering at *Apex Cloud Systems*.
- **Key Capabilities Shown:**
  - Company Profile Management: Industry, global locations, size, corporate website, and verified badge (`/app/company`).
  - Talent Discovery: Filtering candidates by seniority, time zone overlap, verified English proficiency, and tech stack (`/app/talents`).
  - Job Requisition Management: Publishing salary-transparent engineering roles with instant applicant matching (`/app/jobs`).
  - Candidate Pipeline: Managing applicants from `Under Review` to `Shortlisted`, `Interview`, and `Offered` (`/app/applications`).
  - Technical Interview Scheduling: Managing scheduled Google Meet sessions with real-time candidate responses (`/app/interviews`).
  - Employer Settings: Real-time preference persistence and password management (`/app/settings`).

### Persona 3: Elite Candidate / Engineer (`/candidate`)
- **Talent Profile:** Elena Rostova, Senior Distributed Systems Architect (Medellín, Colombia).
- **Key Capabilities Shown:**
  - 5-Step Onboarding Stepper: Interactive wizard capturing skills, experience, and compensation expectations (`/candidate/onboarding`).
  - Market Privacy Controls: Toggle between `Active` (marketplace visible), `Private` (only applied companies), and `Archived` (`/candidate/profile`).
  - Job Discovery & Bookmarking: Save high-salary vetted roles with persistent bookmarking (`/candidate/saved-jobs`).
  - Application Tracking: Real-time status inspection, interview scheduling, and response management (Accept / Decline / Reschedule) (`/candidate/applications`).
  - Support & Help Desk: Direct ticket submission and staff response review via global Support modal.

---

## 4. 15-Minute Demonstration Walkthrough Script

### Phase 1: Candidate Experience (Minutes 0–5)
1. **Navigate to Candidate Workspace (`/candidate`):**
   - Point out the active onboarding status banner and profile completeness gauge.
2. **Open the Candidate Onboarding Stepper (`/candidate/onboarding`):**
   - Show the 5-step intuitive wizard: Basic Info, Bio & Headline, Skills & Roles, Career History, and Privacy & Finishing.
   - Demonstrate persistent draft saving and market visibility selection (`Active` vs `Private`).
3. **Explore Job Search & Saved Jobs (`/candidate/jobs` & `/candidate/saved-jobs`):**
   - Filter by distributed systems roles. Bookmark a job and navigate to Saved Jobs to demonstrate instant bookmark persistence.
4. **Inspect Application & Interview Response (`/candidate/applications`):**
   - Review the scheduled interview for *Apex Cloud Systems*. Show the candidate response status (`Accepted`) with Google Meet link.

### Phase 2: Employer Experience (Minutes 5–10)
1. **Navigate to Employer Workspace (`/app`):**
   - Highlight the live talent matching metrics and pipeline overview.
2. **Review Company Profile (`/app/company`):**
   - Show the newly unified company profile editor with verified employer credentials, company size, and headquarters.
3. **Review Applicant Pipeline (`/app/applications`):**
   - Show applicant cards across pipeline stages: `Under Review`, `Shortlisted`, `Interview`, `Offered`.
4. **Settings & Security (`/app/settings`):**
   - Demonstrate the real backend persistence of notification preferences and session password updates.

### Phase 3: Super Admin Governance & Enterprise Security (Minutes 10–15)
1. **Navigate to Admin Workspace (`/admin`):**
   - Review platform-wide health, active companies, and candidate counts.
2. **Inspect Operations Governance (`/admin/team` & `/admin/approvals`):**
   - Show individual operations accounts with least-privilege role scopes. Demonstrate that only the Super Admin can approve exceptional requests.
3. **Audit Log Inspection (`/admin/audit-logs`):**
   - Highlight that every role update, job moderation, and security-sensitive action is permanently logged with IP and actor details.
4. **Help Desk & Support Desk (`/admin/support`):**
   - Show resolved and pending customer tickets, staff responses, and SLA tracking.

---

## 5. Demonstration Environment Reset

To reset the demonstration environment to a pristine state at any time:

```bash
# From repository root
npm --prefix server run demo:seed
```

This idempotent script:
1. Connects to `hirevoxa_qa`.
2. Verifies the database is NOT production `hirevoxa`.
3. Purges all previous demo records tagged `isDemoRecord: true`.
4. Seeds 4 flagship companies, employer accounts, 5 elite LatAm candidates, 4 verified jobs, applications, interviews, and support tickets.
5. Preserves permanent Super Admin and non-demo platform data untouched.
