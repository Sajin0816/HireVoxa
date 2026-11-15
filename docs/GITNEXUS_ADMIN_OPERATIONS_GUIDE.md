# GITNEXUS — PRODUCTION ADMIN OPERATIONS GUIDE & RUNBOOK

**Document Version:** 2.0.0  
**Brand Identity:** GitNexus (formerly Hirevoxa)  
**Target Environment:** Production (`hirevoxa`) & QA Testing (`hirevoxa_qa`)  
**Audience:** Platform Owner, Operations Administrators, Site Reliability Engineers, Security Officers  
**Classification:** Internal Confidential / Administrative Operations  

---

## 1. Platform Admin Architecture

GitNexus features a hardened, enterprise-grade administrative workspace located at `/admin` (API mounted at `/api/admin/*`). The system is architected around least-privilege role-based access control (RBAC), live database session verification, cryptographic team onboarding, and append-only audit logging.

### Role Hierarchy & Responsibilities

```
                         ┌─────────────────────────┐
                         │       SUPER_ADMIN       │
                         │ (Root Platform Control) │
                         └────────────┬────────────┘
                                      │
       ┌──────────────────────────────┼──────────────────────────────┐
       │                              │                              │
┌──────▼──────┐                ┌──────▼──────┐                ┌──────▼──────┐
│ OPERATIONS  │                │  RECRUITER  │                │   SUPPORT   │
│    ADMIN    │                │  (Talent &  │                │    ADMIN    │
│(Governance) │                │  Workflow)  │                │ (Helpdesk)  │
└──────┬──────┘                └─────────────┘                └─────────────┘
       │
┌──────▼──────┐
│   ANALYST   │
│ (Read-Only) │
└─────────────┘
```

1. **Super Admin (`super_admin`)**:
   * Root platform owner.
   * Full platform visibility across metrics, users, jobs, candidates, interviews, billing, and audit logs.
   * Exclusive authority to configure system settings, modify administrative roles, and invite or promote other Super Admins (protected by a re-authentication password check).
   * Guarded by the **Last Active Super Admin Invariant**: the last active Super Admin can never be demoted, suspended, or deleted.

2. **Operations Admin (`operations_admin`)**:
   * Day-to-day platform governance, compliance, and quality control.
   * Verifies employers, moderates job listings, audits candidate profiles, inspects application feedback, and manages non-super-admin team members.
   * Restricted: Cannot invite or promote anyone to `super_admin`, cannot alter billing/revenue configurations, and cannot modify platform settings.

3. **Recruiter (`recruiter`)**:
   * Hiring workflow and candidate matching operations.
   * Curates vetted talent pools, manages candidate requisitions, monitors candidate applications, and schedules technical interviews.
   * Restricted: Cannot verify companies, cannot manage administrative team accounts, and cannot access platform financial data.

4. **Support Admin (`support_admin`)**:
   * User support, dispute triage, and platform troubleshooting.
   * Manages support tickets, assists with verification requests, and views basic profile records.
   * Restricted: Cannot moderate jobs, cannot change user roles, and cannot access audit logs or financials.

5. **Analyst (`analyst`)**:
   * Business intelligence, compliance monitoring, and performance auditing.
   * Read-only access to KPI dashboards, operational metrics, candidate summaries, and formula-safe CSV reports.
   * Deny-by-default: All `POST`, `PUT`, `PATCH`, and `DELETE` requests are rejected with `HTTP 403 Forbidden`.

---

## 2. First Super Admin Bootstrap

Public registration endpoints (`POST /api/auth/register`) strictly reject attempts to register with `role: 'admin'`. The first Super Admin must be provisioned via the internal, hardened CLI bootstrap utility.

### Security Invariants Enforced by Bootstrap CLI
* **No Command-Line Passwords**: Passing `--password` on the CLI is strictly prohibited to prevent credential exposure in shell history (`~/.bash_history`), process listings (`ps aux`), and CI logs.
* **Single Active Super Admin Lock**: If an active Super Admin exists in the target database, the script immediately aborts with `Single-Super-Admin lock active`.
* **Complexity Validation**: Passwords must contain at least 10 characters, at least one digit, and at least one special character.
* **Multi-Factor Production Safeguards**: Execution against the production database `hirevoxa` is blocked by default safety policy. An environment variable alone is NOT sufficient. Production execution requires:
  1. `ALLOW_PRODUCTION_BOOTSTRAP=true`
  2. Mandatory CLI flag: `--production-emergency-override`
  3. Confirmation phrase: `CONFIRM_EMERGENCY_PRODUCTION_OVERRIDE_HIREVOXA`
  4. Explicit target database confirmation matching `hirevoxa`
  5. Explicit target environment confirmation matching `production`

### Step-by-Step Operator Instructions

#### For Local QA Verification (`hirevoxa_qa`):
```bash
cd G:\HireVoxa\server

# Interactive masked prompt (recommended):
node src/scripts/bootstrapAdmin.js --email "qa+superadmin@example.com" --name "QA Super Admin"

# Or via subshell environment variable:
BOOTSTRAP_ADMIN_PASSWORD="<STRONG_PASSWORD_MIN_10_CHARS>" node src/scripts/bootstrapAdmin.js --email "qa+superadmin@example.com" --name "QA Super Admin"
```

#### For Production Launch (`hirevoxa`):
> [!IMPORTANT]
> The operator must set `ALLOW_PRODUCTION_BOOTSTRAP=true`, pass `--production-emergency-override`, and provide authoritative production MongoDB credentials in the execution shell. Never commit production credentials.

```bash
cd G:\HireVoxa\server

# Production initial bootstrap with interactive multi-factor verification:
ALLOW_PRODUCTION_BOOTSTRAP=true node src/scripts/bootstrapAdmin.js \
  --email "owner@gitnexus.com" \
  --name "Platform Owner" \
  --production-emergency-override
```
When prompted, type:
1. `CONFIRM_EMERGENCY_PRODUCTION_OVERRIDE_HIREVOXA`
2. `hirevoxa` (target database confirmation)
3. `production` (target environment confirmation)
4. Enter the masked root password.

### Database Verification
Connect to your MongoDB cluster via `mongosh` or MongoDB Compass and verify the newly provisioned document:
```javascript
// Switch to authoritative database
use hirevoxa;

// Query the provisioned Super Admin (sensitive hash masked)
db.users.findOne(
  { email: "owner@gitnexus.com", role: "admin" },
  { password: 0 }
);

// Verify that strictly ONE active Super Admin exists
db.users.countDocuments({
  role: "admin",
  adminRole: { $in: ["super_admin", "owner", null] },
  status: "active"
}); // Expected output: 1
```

---

## 3. Emergency Account Recovery & Rollback

If the primary Super Admin account becomes inaccessible, locked, or credentials are lost, the emergency recovery procedure restores administrative control.

### Safety Model & Pre-Flight Checks
1. **CLI-Only Access**: Recovery logic is strictly bound to internal CLI scripts (`bootstrapAdmin.js` and `bootstrap_super_admin.js`). Zero public HTTP routes or application controllers expose recovery functionality.
2. **Accidental Replacement Prevention**: Passing `--force-recovery` with a different email than the existing Super Admin will **REJECT** immediately by default. Replacing an active Super Admin with a new identity requires the explicit `--replace-super-admin` flag and dual identity confirmation.
3. **Five-Point Identity & Environment Verification**:
   - Current administrator identity confirmation (must match existing Super Admin email).
   - Replacement administrator identity confirmation (must match requested recovery email).
   - Target database confirmation (must match connected database).
   - Target environment confirmation (must match active environment).
   - Recovery confirmation phrase: `CONFIRM_RECOVERY_OVERWRITE_OWNER`.
4. **Single Super Admin Invariant**: If recovery provisions a replacement Super Admin, the previous Super Admin is automatically **demoted to Operations Admin and suspended** with audit trail preservation (`supersededReason`), ensuring strictly ONE active Super Admin exists at all times.
5. **Safe Rollback Procedure**: If an emergency takeover must be reversed, the built-in `--rollback` command restores the original Super Admin, demotes the replacement, and audits the transition.
6. **Zero Credential Leaks in Audit Logs**: All recovery and rollback actions (both successful and failed attempts) write immutable records to `AuditLog`. Password strings, tokens, and bcrypt hashes are completely redacted (`[REDACTED]`).

### Procedure A: Credential Recovery of Existing Super Admin (Lost Password / Account Locked)
When recovering access for the *same* Super Admin email:
```bash
cd G:\HireVoxa\server

# For QA:
node src/scripts/bootstrapAdmin.js --email "owner@gitnexus.com" --force-recovery

# For Production (requires multi-factor override):
ALLOW_PRODUCTION_BOOTSTRAP=true node src/scripts/bootstrapAdmin.js \
  --email "owner@gitnexus.com" \
  --force-recovery \
  --production-emergency-override
```
When prompted:
1. Confirm target database and environment.
2. Type `CONFIRM_RECOVERY_OVERWRITE_OWNER`.
3. Provide the new strong password.

### Procedure B: Super Admin Replacement (Emergency Ownership Takeover)
When replacing an inaccessible or compromised Super Admin with a *new* administrator email:
```bash
cd G:\HireVoxa\server

# Execute replacement takeover (QA):
node src/scripts/bootstrapAdmin.js \
  --email "newowner@gitnexus.com" \
  --name "New Platform Owner" \
  --force-recovery \
  --replace-super-admin

# Execute replacement takeover (Production):
ALLOW_PRODUCTION_BOOTSTRAP=true node src/scripts/bootstrapAdmin.js \
  --email "newowner@gitnexus.com" \
  --name "New Platform Owner" \
  --force-recovery \
  --replace-super-admin \
  --production-emergency-override
```
When prompted:
1. Confirm current Super Admin email.
2. Confirm replacement Super Admin email.
3. Confirm target database (`hirevoxa`) and environment (`production`).
4. Type `CONFIRM_RECOVERY_OVERWRITE_OWNER`.
5. Enter the new root password.

### Procedure C: Account Recovery Rollback
If an emergency replacement was temporary or must be rolled back to the original Super Admin:
```bash
cd G:\HireVoxa\server

node src/scripts/bootstrapAdmin.js \
  --rollback \
  --restore-admin "originalowner@gitnexus.com"
```
When prompted:
1. Confirm current Super Admin email (the temporary owner).
2. Confirm restored Super Admin email (`originalowner@gitnexus.com`).
3. Confirm target database and environment.
4. Type `CONFIRM_ROLLBACK_RESTORE_SUPER_ADMIN`.
5. Enter new password for the restored owner (or leave unset to keep existing hash).

The script restores `originalowner@gitnexus.com` to `active` `super_admin`, demotes and suspends the temporary owner to `operations_admin`, and writes `ADMIN_RECOVERY_ROLLBACK` to `AuditLog`.

### Verification After Recovery or Rollback
Verify the audit log and user status in MongoDB:
```javascript
use hirevoxa;

// Inspect recent recovery / rollback audit logs
db.auditlogs.find(
  { action: { $in: ["ADMIN_BOOTSTRAP_RECOVERY", "ADMIN_RECOVERY_ROLLBACK", "ADMIN_STATUS_UPDATED"] } }
).sort({ createdAt: -1 }).limit(5);

// Verify strictly ONE active Super Admin exists
db.users.find(
  { role: "admin", adminRole: "super_admin", status: "active" },
  { name: 1, email: 1, adminRole: 1, status: 1 }
);
```

---

## 4. Operations Team Onboarding

Once the Super Admin is provisioned, additional operations team members must be invited through the Admin Panel interface.

### Step-by-Step Invitation Flow

```
┌─────────────────────┐      1. Invite Form       ┌──────────────────────┐
│  Super Admin at     │ ────────────────────────> │  MongoDB             │
│  /admin/team        │                           │  hirevoxa.           │
└─────────────────────┘                           │  admininvitations    │
                                                  └──────────┬───────────┘
                                                             │ 2. URL with
                                                             │    #token=...
                                                             ▼
┌─────────────────────┐      3. Form Submit       ┌──────────────────────┐
│  New Administrator  │ ────────────────────────> │  /accept-invitation  │
│  at /login          │                           │  Sets credentials    │
└─────────────────────┘                           └──────────────────────┘
```

1. **Dispatching Invitations**:
   * Navigate to `/admin/team`.
   * Click **Invite Team Member**.
   * Enter the user's corporate email address and select the target role (`OPERATIONS_ADMIN`, `RECRUITER`, `SUPPORT_ADMIN`, `ANALYST`).
   * **Super Admin Privilege Elevation**: If inviting a `SUPER_ADMIN`, the UI requires the inviter to re-enter their current password to confirm authorization.
   * The server generates a 32-byte cryptographic token (`crypto.randomBytes(32).toString('hex')`). Only the SHA-256 hash is stored in MongoDB; the plaintext token is never stored in the database.
   * An invitation URL is constructed using the URL fragment format:  
     `https://<CLIENT_URL>/accept-invitation#token=<RAW_TOKEN>`  
     *(The URL fragment `#` ensures the token is processed purely client-side and never leaks to server, reverse proxy, or CDN access logs).*

2. **Invitation Acceptance**:
   * Invitee opens the link in their browser.
   * The page enforces `Referrer-Policy: no-referrer` to prevent token leakage.
   * Invitee enters their full name and sets a strong password.
   * The server verifies token expiration (48-hour window) and executes an **atomic conditional mutation** (`findOneAndUpdate` with `{ status: 'pending', expiresAt: { $gt: new Date() } }`), eliminating race conditions and preventing double-redemption.
   * Account is created with `role: 'admin'`, and the invitation document transitions to `status: 'accepted'`.

3. **Managing Existing Members**:
   * **Role Changes**: Super Admins can promote or demote members (except the last active Super Admin).
   * **Suspension**: Clicking **Suspend** updates the account to `status: 'suspended'`. The server's `authMiddleware` validates user status in the database on every authenticated mutation, ensuring active sessions are **revoked immediately without waiting for JWT expiration**.
   * **Reactivation**: Suspended members can be restored to `status: 'active'`.

---

## 5. RBAC Permission Matrix

The platform strictly enforces the following table-driven permission matrix across both client route guards and backend API controllers:

| Permission Key | Description | Super Admin | Operations Admin | Recruiter | Support Admin | Analyst |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `VIEW_ADMIN_DASHBOARD` | Access administrative summary KPIs | Yes | Yes | Yes | Yes | Yes |
| `VIEW_USERS` | View user directory | Yes | Yes | No | Yes | Yes |
| `MANAGE_USERS` | Suspend/reactivate users | Yes | Yes | No | No | No |
| `VIEW_COMPANIES` | View employer profiles & listings | Yes | Yes | Yes | Yes | Yes |
| `VERIFY_COMPANIES` | Verify or reject employer accounts | Yes | Yes | No | No | No |
| `VIEW_JOBS` | View all job listings across tenants | Yes | Yes | Yes | Yes | Yes |
| `MODERATE_JOBS` | Suspend non-compliant jobs | Yes | Yes | No | No | No |
| `VIEW_CANDIDATES` | View candidate network directory | Yes | Yes | Yes | Yes | Yes |
| `VERIFY_CANDIDATES` | Update candidate verification tier | Yes | Yes | Yes | No | No |
| `VIEW_APPLICATIONS` | View application submissions | Yes | Yes | Yes | Yes | Yes |
| `INTERVENE_APPLICATIONS`| Override application status & notes | Yes | Yes | Yes | No | No |
| `VIEW_INTERVIEWS` | View scheduled technical sessions | Yes | Yes | Yes | Yes | Yes |
| `MANAGE_TEAM` | View administrative team roster | Yes | Yes | No | No | No |
| `INVITE_ADMIN` | Invite non-super-admin team members | Yes | Yes | No | No | No |
| `INVITE_SUPER_ADMIN` | Invite or promote a Super Admin | Yes | **No** | **No** | **No** | **No** |
| `CHANGE_ADMIN_ROLES` | Alter team member role tiers | Yes | **No** | **No** | **No** | **No** |
| `REVOKE_ADMIN` | Suspend/revoke administrative accounts | Yes | Yes* | **No** | **No** | **No** |
| `VIEW_AUDIT_LOGS` | Inspect immutable audit log stream | Yes | Yes | No | No | Yes |
| `VIEW_EMAIL_MONITORING`| View transactional email delivery logs | Yes | Yes | No | No | No |
| `VIEW_BILLING` | Access invoices & revenue metrics | Yes | **No** | **No** | **No** | No |
| `MANAGE_SETTINGS` | Modify platform-wide configurations | Yes | **No** | **No** | **No** | **No** |
| `EXPORT_REPORTS` | Download formula-safe CSV reports | Yes | Yes | Yes | No | Yes |

*\*Operations Admins can only suspend Support Admins, Recruiters, and Analysts. They cannot suspend or modify Super Admins.*

---

## 6. Daily Operations Guide

### A. Employer Verification
1. Navigate to `/admin/companies`.
2. Review company legal name, website, and tax registration details.
3. Click **Verify Company** or **Reject**. Enter a mandatory audit note explaining the decision.
4. The company status updates to `Verified` in MongoDB, and the employer is granted posting privileges.

### B. Candidate Oversight & Verification
1. Navigate to `/admin/candidates`.
2. Search by name, technical skills (`React`, `Python`, `Go`, `Kubernetes`), or country.
3. Click **View Profile** to inspect verified experience and skills.
4. Toggle verification status to `Verified Candidate` to elevate visibility in employer discovery searches.
5. *Privacy Safeguard*: Sensitive resume buffer data and raw contact details are automatically redacted from admin overview endpoints.

### C. Job Moderation
1. Navigate to `/admin/jobs`.
2. Inspect open requisitions for salary transparency and compliance.
3. If a listing violates platform guidelines, click **Suspend Listing** and provide a required reason (e.g. *Misleading compensation structure*).
4. The job status transitions to `Suspended`, immediately hiding it from candidate discovery.

### D. Application Interventions & Status History
1. Navigate to `/admin/applications`.
2. In the event of an employer dispute or abandoned candidate application, administrators can update the status (e.g. from `Submitted` to `Shortlisted` or `Archived`).
3. Interventions append to an immutable `statusHistory` array with actor timestamp, preserving historical integrity.

---

## 7. Security and Audit Monitoring

### Database-Backed Rate Limiting
To defend against brute-force attacks in serverless and distributed environments, authentication attempts and invitation redemptions are governed by MongoDB-backed rate limiting (`RateLimitAttempt` collection):
* **Admin Login Endpoint**: Capped at 5 failed attempts per IP / account per 15-minute window.
* **Invitation Acceptance Endpoint**: Capped at 10 attempts per IP per 15-minute window.
* Expired attempt records are automatically cleared via MongoDB TTL indexes.

### Audit Log Inspection
Every administrative action creates an append-only document in `auditlogs`:
```javascript
use hirevoxa;
db.auditlogs.find({ outcome: "success" }).sort({ createdAt: -1 }).limit(10);
```
**Sensitive Field Redaction**: The audit logging engine automatically strips passwords, authorization tokens, credential hashes, and resume buffers before writing to storage.

---

## 8. Database and Infrastructure Operations

### Isolation Architecture
* **Production Database**: `hirevoxa`
* **QA / Preview Database**: `hirevoxa_qa`
* **Fail-Closed Isolation**: Preview deployments strictly require `MONGODB_DB_NAME=hirevoxa_qa`. Any Preview deployment configured with `hirevoxa` refuses to boot and fails closed.

### Backup and Restore Procedures

#### Automated Production Backup (`mongodump`):
```bash
# Take a point-in-time snapshot of production:
mongodump --uri="<MONGODB_PRODUCTION_URI>" --db=hirevoxa --out=/backups/$(date +%F)_hirevoxa_backup
```

#### Restoring from Backup (`mongorestore`):
```bash
# Restore snapshot into target database (test restore into hirevoxa_qa first):
mongorestore --uri="<MONGODB_QA_URI>" --db=hirevoxa_qa /backups/<BACKUP_FOLDER>/hirevoxa
```

---

## 9. Transactional Email Operations

The platform utilizes **Resend** as its transactional email delivery provider for administrative invitations and hiring lifecycle notifications.

### Required Environment Configuration
* `RESEND_API_KEY`: Server-side API key starting with `re_...`.
* `EMAIL_FROM`: Authoritative sender header (e.g., `GitNexus <notifications@gitnexus.com>`).
* `CLIENT_URL`: Authoritative frontend URL (e.g., `https://gitnexus.com`).

### Delivery Telemetry & Honesty Guard
* In environments where `RESEND_API_KEY` is not configured, the system operates in **Delivery Honesty Mode**:
  * The API records the invitation in MongoDB.
  * Returns `deliveryStatus: 'blocked'`.
  * The UI presents an amber warning banner informing the administrator that email delivery was not performed, allowing manual link copying.
* In QA test environments (`QA_LOCAL_OUTBOX=true`), invitation tokens are captured locally in `scratch/qa_email_outbox.json` for automated verification without sending live emails.

---

## 10. Incident Response Playbooks

### Playbook A: Compromised Administrator Account
1. Log in as Super Admin and navigate to `/admin/team`.
2. Locate the compromised user and click **Suspend**.
3. Confirm suspension. The compromised JWT session is revoked immediately on the next request.
4. Query the audit logs to assess all actions taken by the compromised account:
   ```javascript
   use hirevoxa;
   db.auditlogs.find({ actorEmail: "<COMPROMISED_EMAIL>" }).sort({ createdAt: -1 });
   ```

### Playbook B: Lost Root Super Admin Credentials
1. Coordinate with platform engineering to obtain an authorized terminal session on the production host.
2. Execute the emergency recovery command:
   ```bash
   ALLOW_PRODUCTION_BOOTSTRAP=true node src/scripts/bootstrapAdmin.js --email "<NEW_OWNER_EMAIL>" --name "Platform Owner" --force-recovery
   ```
3. Enter the recovery confirmation phrase `CONFIRM_RECOVERY_OVERWRITE_OWNER`.
4. Log in immediately and rotate all team credentials.

### Playbook C: Database Connection Degradation
1. Check backend health diagnostics at `https://<API_DOMAIN>/api/health`.
2. Confirm `connectionState` and `database`.
3. If state reports `connection_failed`, check network peering and IP access lists in MongoDB Atlas.

---

## 11. Super Admin Approval Center & Governance Workflow

To enforce owner-controlled operations without giving unrestricted permissions to team members, GitNexus implements an asynchronous **Approval Request & Decision Workflow**.

### Governance Principles
1. **Least-Privilege Baseline**: Operations Admins, Recruiters, Support Admins, and Analysts operate with strictly defined permission bounds.
2. **Dynamic Request Escalation**: When an Operations Admin attempts an action exceeding their assigned role, the system intercepts the request, generates an `UNAUTHORIZED_ACCESS_ATTEMPT` audit log, and permits the operator to submit an explicit `ApprovalRequest` to the Super Admin.
3. **Owner-Only Decision Authority**: Only the Platform Owner (`super_admin`) has the authority to approve or reject requests. Self-approval is strictly forbidden (`requesterId !== deciderId`).
4. **Exact Scope & Expiration Binding**: Each approved request produces a time-limited one-time execution token (`expiresAt` = 24h), strictly bound to the target resource, permission, and payload hash.
5. **Traceable Audit Differential**: Exceptional executions require the `x-approval-request-id` header. The audit trail links the execution directly to the approving Super Admin and captures before-and-after state diffs.

### Super Admin Activity Dashboard
Located at `/admin/approvals` (API: `GET /api/admin/governance/activity`), the dashboard surfaces:
* Pending approval requests awaiting Platform Owner review.
* Unauthorized access attempts and security alerts across the administrative workspace.
* Historical approved/rejected governance requests with full payload inspection.

---

## 12. Operations Team Onboarding: Staged Member Status

### Operations Admin Provisioning
* **Designated Recipient:** `princejha2028@gmail.com`
* **Assigned Role:** `Operations Admin` (`operations_admin`)
* **Staged Invitation ID:** `6af9b27acfcc455e638c1402`
* **Status:** `pending` (Cryptographic token generated; SHA-256 hash stored in MongoDB Atlas)
* **Delivery Status:** `blocked` / **PENDING OWNER APPROVAL**
* **Outbox Record:** Recorded in local QA outbox (`scratch/qa_email_outbox.json`) with `#token=...` fragment.
* **External Email Policy:** Strictly held. No external email is dispatched until explicit Platform Owner approval is granted.

---

## 13. Production Launch Checklist

| Area | Checkpoint | Status | Verification Detail |
| :--- | :--- | :---: | :--- |
| **Bootstrap** | Single Super Admin bootstrap CLI implemented | **VERIFIED** | Enforces complexity, rejects CLI passwords, single-owner lock. |
| **RBAC** | 5 canonical roles enforced on API | **VERIFIED** | Table-driven permissions matrix passing 23/23 RBAC tests. |
| **Governance** | Super Admin Approval Center & RBAC workflow | **VERIFIED** | 13/13 governance tests pass; self-approval prohibited; before/after diffs. |
| **Invitations** | Cryptographic 32-byte token with SHA-256 hash | **VERIFIED** | 48-hour expiration, atomic acceptance, URL fragment masking. |
| **Session Security** | In-database status verification on mutation | **VERIFIED** | Suspended accounts immediately rejected (HTTP 403 Forbidden). |
| **Audit Logs** | Immutable append-only logging with outcomes & diffs | **VERIFIED** | Sensitive credential fields redacted; before/after JSON diffs. |
| **Database Isolation**| Production (`hirevoxa`) vs QA (`hirevoxa_qa`) | **VERIFIED** | Fail-closed preview protection verified. |
| **Full Test Suite** | Backend automated test pass | **VERIFIED** | 309/309 tests passing across 33 test suites. |
| **Frontend Build** | Production Vite build & lint | **VERIFIED** | Zero syntax errors, zero lint errors, build in 3.46s. |
| **Live QA Verification**| End-to-end admin lifecycle verified | **VERIFIED** | 9/9 checkpoints verified via Chrome CDP with evidence screenshots. |
| **Team Onboarding** | Operations Admin staged (`princejha2028@gmail.com`) | **STAGED** | Invitation generated in `hirevoxa_qa`; external email held for owner approval. |
| **Production Secrets** | `RESEND_API_KEY` & production MongoDB URI | **PENDING** | To be injected by Platform Owner during final Go-Live. |
