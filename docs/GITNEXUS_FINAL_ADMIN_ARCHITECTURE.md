# GITNEXUS — FINAL ADMIN PANEL ARCHITECTURE
## Enterprise Governance, Single-Owner Invariant, Transaction Safety & Complete Administration Shell

**Project:** GitNexus (formerly Hirevoxa)  
**Repository:** `G:\HireVoxa`  
**Branch:** `feature/admin-panel`  
**Database Target:** MongoDB Atlas (`hirevoxa_qa`)  
**Architecture Status:** Production/Demonstration Hardened  

---

## 1. Executive Architectural Overview

GitNexus provides an owner-controlled administration architecture engineered for high-trust recruitment marketplace operations. Rather than treating all administrative users as peers with shared root privileges, GitNexus strictly bifurcates administrative authority into two distinct ownership tiers, complemented by four specialized operational sub-roles.

```
                      +----------------------------------+
                      |          PRIMARY OWNER           |
                      |   (Sole Ultimate Authority)     |
                      |  - isPrimaryOwner: true          |
                      |  - Crown/Shield Governance Tier  |
                      +-----------------+----------------+
                                        |
                 +----------------------+----------------------+
                 |                                             |
  +--------------v---------------+              +--------------v---------------+
  |    ADDITIONAL SUPER ADMIN    |              |      EMERGENCY RECOVERY      |
  |  - Broad Operational Control |              |   - CLI-Only Dual Confirm    |
  |  - No Transfer / No Appoint  |              |   - Phrase Gated & Audited   |
  |  - isPrimaryOwner: false     |              +------------------------------+
  +--------------+---------------+
                 |
  +--------------+---------------------------------------+
  |              |                       |               |
+-v------------+-v---------------------+-v-------------+-v----------------+
|  OPERATIONS  |       RECRUITER       |    SUPPORT    |     ANALYST      |
|    ADMIN     |         ADMIN         |     ADMIN     |     (VIEWER)     |
| (Team/Ops)   | (Candidates/Pipeline) | (Tickets/QA)  | (Read-Only Data) |
+--------------+-----------------------+---------------+------------------+
```

---

## 2. Definitive Administrative Hierarchy

| Role Tier | Canonical Identifier | Primary Authority | Privilege Scope | Protection & Safeguards |
|---|---|---|---|---|
| **Primary Owner** | `role: 'admin'`, `adminRole: 'super_admin'`, `isPrimaryOwner: true` | Definitive Platform Authority | Full control over entire platform, billing, policies, and administrators. Can invite/revoke Super Admins and transfer platform ownership. | Cannot be demoted, suspended, or deleted via API. Protected by MongoDB partial unique index and transaction-safe invariant. |
| **Additional Super Admin** | `role: 'admin'`, `adminRole: 'super_admin'`, `isPrimaryOwner: false` | Operational Super Administrator | Full access to operational marketplace modules (Companies, Jobs, Candidates, Applications, Interviews, Support, Approvals). | Cannot transfer ownership, appoint Super Admins, alter governance recovery, or access Primary Owner governance settings. |
| **Operations Admin** | `role: 'admin'`, `adminRole: 'operations_admin'` | Operational Team Lead | Manages standard operational admins, users, and companies. Submits approval requests for out-of-scope actions. | Cannot access Super Admin governance, billing, or security credentials. |
| **Recruiter Admin** | `role: 'admin'`, `adminRole: 'recruiter'` | Talent Pipeline Manager | Manages candidates, job moderation, interviews, and applications. | Strictly restricted from team management, billing, and system settings. |
| **Support Admin** | `role: 'admin'`, `adminRole: 'support_admin'` | Helpdesk & Triage Lead | Resolves support tickets, inspects user status, and views communications. | Read-only across high-risk data; no modification of financial or team accounts. |
| **Analyst / Viewer** | `role: 'admin'`, `adminRole: 'analyst'` | Operational Auditor | Read-only access to dashboards, reports, and non-sensitive analytics. | Mutation requests strictly blocked across all resources (HTTP 403). |

---

## 3. Four Security Remediations (Formally Implemented & Verified)

### FIX 1: Transaction-Safe Ownership Transfer (`superAdminController.js`)
Ownership transfer from predecessor to successor is executed inside a MongoDB multi-document replica-set transaction session (`mongoose.startSession()` + `session.withTransaction()`):
1. **Current Owner Re-Verification:** Authoritatively re-verifies inside the session that the caller remains `isPrimaryOwner: true`.
2. **Successor Re-Verification:** Authoritatively re-verifies that the target successor exists, is `role: 'admin'`, possesses canonical `adminRole: 'super_admin'`, and is not suspended.
3. **Atomic Demotion & Invalidation:** Predecessor document is updated to `isPrimaryOwner: false` and `tokenVersion` is incremented (`$inc: { tokenVersion: 1 }`).
4. **Atomic Promotion & Invalidation:** Successor document is updated to `isPrimaryOwner: true` and `tokenVersion` is incremented (`$inc: { tokenVersion: 1 }`).
5. **Collection-Level Invariant Query:** Inside the session, `User.countDocuments({ isPrimaryOwner: true }).session(session)` is evaluated. If the count is not strictly equal to 1, the transaction aborts and rolls back completely.
6. **Concurrency Protection:** In-memory demo mode fallback synchronously applies identical validations and rolls back state upon invariant mismatch.

### FIX 2: Database-Level Single-Owner Constraint (`User.js`)
Enforced directly by the MongoDB storage engine via a partial unique index:
```javascript
userSchema.index(
  { isPrimaryOwner: 1 },
  { unique: true, partialFilterExpression: { isPrimaryOwner: true } }
);
```
- **Non-Owner Scalability:** Permits unlimited documents with `isPrimaryOwner: false` or omitted.
- **Strict Uniqueness:** Rejects any concurrent or unauthorized insertion or update attempting to create a second document with `isPrimaryOwner: true` with error code `11000` (E11000 duplicate key error).

### FIX 3: Atomic Session Invalidation
Every ownership transfer atomically increments `tokenVersion` on both predecessor and successor:
- Existing JWT tokens signed with earlier `tokenVersion` values are immediately rejected with HTTP 401 (`Session has been revoked due to a security update or password change. Please log in again.`).
- Both parties are compelled to re-authenticate, receiving freshly minted JWT claims reflecting their exact current authority levels.

### FIX 4: Strict QA Invitation-Link Gating
Acceptance URLs (`inviteUrl`) containing activation tokens are strictly suppressed in production and non-QA databases:
```javascript
const isQaLinkAllowed = process.env.NODE_ENV !== 'production' && getDbName() === 'hirevoxa_qa';
inviteUrl: isQaLinkAllowed ? inviteUrl : undefined
```
- If connected to `hirevoxa` (Production) or running in `NODE_ENV === 'production'`, `inviteUrl` is returned as `undefined`.
- Tokens are never persisted in plaintext, never logged to console/files, and never exposed in audit metadata.

---

## 4. Backend Request Lifecycle & Security Middleware

Every request targeting `/api/admin/*` traverses a layered security pipeline:

```
[Incoming HTTP Request]
         │
         ▼
[1. Helmet Security Headers & CORS]
         │
         ▼
[2. Rate Limiting (express-rate-limit)]
         │
         ▼
[3. authMiddleware: JWT Verification & Live tokenVersion Check]
    - Decodes JWT using getJwtSecret()
    - Authoritative database lookup of live status and tokenVersion
    - Rejects suspended accounts (403) and stale tokens (401)
         │
         ▼
[4. adminAuthMiddleware: Live Role & Identity Validation]
    - Verifies authoritative database role === 'admin'
    - Normalizes canonical adminRole
    - Live Primary Owner resolution via isPrimaryOwnerUser()
    - Binds authoritative live user state to req.user and req.adminUser
         │
         ▼
[5. Route Authorization Middleware]
    - requirePermission(perm): Checks matrix permissions
    - requirePrimaryOwner: Strictly gates governance routes
         │
         ▼
[6. Controller Execution & Append-Only Audit Logging]
```

---

## 5. Frontend Admin Shell Architecture

The frontend Admin Panel is structured in `client/src/layouts/AdminLayout.jsx` with responsive drawer navigation:
- **Primary Owner Badge:** Displays specialized gold crown badge (`bg-amber-500/20 text-amber-300 border-amber-500/40 ring-1 ring-amber-400/20`).
- **Additional Super Admin Badge:** Displays amber Super Admin badge.
- **Operational Badges:** Distinct colorways for Operations (Cyan), Recruiter (Emerald), Support (Blue), and Analyst (Purple).
- **Owner-Only Nav Gating:** Navigation item `Super Admin Governance` is filtered out client-side for subordinate admins and protected server-side with HTTP 403.
- **Enterprise Dark Palette:** Consistent styling using `#090909`, `#111111`, `#1F1F1F`, and `#262626` borders matching modern SaaS enterprise design standards.
