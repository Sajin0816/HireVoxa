# GITNEXUS — SUPER ADMIN GOVERNANCE & INVITATION PROTOCOL
## Multi-Admin Provisioning, Cryptographic Lifecycle, Ownership Succession & Audit Specifications

**Project:** GitNexus (formerly Hirevoxa)  
**Target Database:** `hirevoxa_qa` (Atlas)  
**Specification Version:** 2.0 (Hardened)  

---

## 1. Governance Principles

1. **Owner Exclusivity:** Only the active Primary Owner possesses authority to invite Additional Super Admins, revoke their privileges, or initiate ownership succession.
2. **Subordinate Non-Escalation:** An Additional Super Admin holds zero privilege to appoint further Super Admins, modify other Super Admins, or alter Primary Owner status.
3. **No Direct Registration:** Public user registration endpoints (`/api/auth/register`) strictly prohibit assigning `role: 'admin'` or `isPrimaryOwner: true`.
4. **CSPRNG Entropy:** Invitation activation tokens are generated using Node.js `crypto.randomBytes(32)` (256 bits of cryptographic entropy).
5. **Zero Token Plaintext Persistence:** Databases store only the SHA-256 digest (`tokenHash`) of the invitation token. The raw token is delivered exclusively through secure email or strictly QA-gated link responses.
6. **Single-Use Invalidation:** Upon successful activation, the invitation is immediately marked `status: 'accepted'` and its token cannot be reused.
7. **Immediate Session Termination:** Revoking a Super Admin or transferring ownership immediately increments `tokenVersion`, invalidating active JWTs across all client devices.

---

## 2. Super Admin Invitation Lifecycle

```
[Primary Owner Initiates Invite]
         │  (Requires Owner Password Re-Authentication)
         ▼
[CSPRNG Token Generation: crypto.randomBytes(32)]
         │
         ▼
[Token Hashed: crypto.createHash('sha256')]
         │
         ▼
[AdminInvitation Document Persisted]
    - email: normalized recipient email
    - role: 'super_admin'
    - tokenHash: sha256(rawToken)
    - status: 'pending'
    - expiresAt: Date.now() + 48 hours
         │
         ▼
[Audit Log Appended: SUPER_ADMIN_INVITED]
         │
         ├─────────────────────────────────────────┐
         ▼                                         ▼
[Production / live DB: hirevoxa]      [QA Environment: hirevoxa_qa]
  - Raw inviteUrl: SUPPRESSED           - inviteUrl returned for testing
  - Dispatched via verified email       - Copied directly in QA UI
         │                                         │
         └────────────────────┬────────────────────┘
                              │
                              ▼
           [Recipient Visits /accept-invitation]
                              │  (Supplies Raw Token + Chooses Password)
                              ▼
           [Token Hash Lookup in AdminInvitation]
                              │
                    ┌─────────┴─────────┐
                    ▼                   ▼
            [Invalid / Expired]     [Valid & Pending]
                    │                   │
                    ▼                   ▼
           [HTTP 400 Rejected]    [User Created / Promoted]
                                  - role: 'admin'
                                  - adminRole: 'super_admin'
                                  - isPrimaryOwner: false
                                  - status: 'active'
                                  - invitation.status = 'accepted'
                                  - Token invalidated immediately
```

---

## 3. Resend and Revocation Protocols

### Resend Protocol (`POST /api/admin/super-admins/:id/resend`)
1. Re-verifies Primary Owner authorization.
2. Locates target pending invitation. Rejects if already `accepted`.
3. Generates a fresh 256-bit CSPRNG token and resets expiration window to `Date.now() + 48 hours`.
4. Updates `tokenHash` and sets `status = 'pending'`, `attemptCount = 0`, and clears previous revocation timestamps.
5. Logs `SUPER_ADMIN_INVITATION_RESENT` in append-only audit trail.

### Revoke Invitation Protocol (`DELETE /api/admin/super-admins/invitations/:id`)
1. Marks invitation status as `revoked`.
2. Sets `revokedAt = new Date()` and captures revocation reason.
3. Logs `SUPER_ADMIN_INVITATION_REVOKED` in append-only audit trail.
4. Any subsequent attempt to accept the token triggers HTTP 400 (`Invitation has been revoked or is no longer valid`).

### Revoke Super Admin Account (`POST /api/admin/super-admins/:id/revoke`)
1. **Primary Owner Re-Authentication:** Requires valid `ownerPassword` in request body.
2. **Owner Immunity Enforcement:** Explicit check verifies target is not `isPrimaryOwner: true`. Primary Owner cannot be revoked or suspended.
3. **Suspension & Session Invalidation:** Sets target `status = 'suspended'` and increments `tokenVersion` (`$inc: { tokenVersion: 1 }`).
4. **Audit Trail:** Logs `SUPER_ADMIN_REVOKED` with target email, actor, and reason.
5. **Immediate Effect:** All future API requests using tokens from the revoked administrator are rejected with HTTP 403 or HTTP 401.

---

## 4. Platform Ownership Transfer Protocol

Platform ownership transfer is the highest-privilege administrative operation on GitNexus:

### Prerequisites & Strict Gating:
1. Initiator must be the verified Primary Owner.
2. Target successor must exist, possess `role: 'admin'`, have `adminRole: 'super_admin'`, and have `status: 'active'`.
3. Cannot transfer ownership to self (`successorId !== req.user.id`).
4. Must supply correct `ownerPassword`.
5. Must supply exact confirmation phrase: `CONFIRM_TRANSFER_PLATFORM_OWNERSHIP`.

### Transaction Execution (MongoDB Replica Set):
```javascript
const session = await mongoose.startSession();
try {
  await session.withTransaction(async () => {
    // 1. Re-verify current owner inside session
    const freshCurrent = await User.findById(currentOwner._id).session(session);
    if (!freshCurrent?.isPrimaryOwner) throw new Error('Caller is no longer Primary Owner.');

    // 2. Re-verify successor inside session
    const freshSuccessor = await User.findById(successorId).session(session);
    if (!freshSuccessor || freshSuccessor.role !== 'admin' || freshSuccessor.status === 'suspended') {
      throw new Error('Successor is not eligible.');
    }

    // 3. Atomically demote predecessor & increment tokenVersion
    await User.updateOne(
      { _id: freshCurrent._id, isPrimaryOwner: true },
      { $set: { isPrimaryOwner: false }, $inc: { tokenVersion: 1 } },
      { session }
    );

    // 4. Atomically promote successor & increment tokenVersion
    await User.updateOne(
      { _id: freshSuccessor._id, isPrimaryOwner: false },
      { $set: { isPrimaryOwner: true }, $inc: { tokenVersion: 1 } },
      { session }
    );

    // 5. Invariant check: exactly one Primary Owner in collection
    const ownerCount = await User.countDocuments({ isPrimaryOwner: true }).session(session);
    if (ownerCount !== 1) throw new Error('Single-owner invariant violated.');
  });
} finally {
  await session.endSession();
}
```

---

## 5. Governance Audit Event Catalog

Every governance action appends an immutable audit log record to `AuditLog`:

| Action Code | Severity | Description | Logged Metadata |
|---|---|---|---|
| `SUPER_ADMIN_INVITED` | `high` | Additional Super Admin invitation dispatched | Recipient email, name, expiration date |
| `SUPER_ADMIN_INVITE_FAILED` | `warning` | Failed attempt to invite Super Admin | Target email, failure reason |
| `SUPER_ADMIN_INVITATION_RESENT` | `info` | Fresh token generated for existing invitation | Recipient email, updated expiry |
| `SUPER_ADMIN_INVITATION_REVOKED` | `warning` | Pending invitation cancelled | Recipient email, actor |
| `SUPER_ADMIN_REVOKED` | `critical` | Super Admin account suspended & session terminated | Target user ID, email, reason, actor |
| `PRIMARY_OWNERSHIP_TRANSFERRED` | `critical` | Ultimate platform ownership transferred | Predecessor email, successor email, timestamp |
| `OWNERSHIP_TRANSFER_FAILED` | `critical` | Failed ownership transfer attempt | Actor email, target successor ID, failure reason |
| `UNAUTHORIZED_PRIMARY_OWNER_REVOCATION_ATTEMPT` | `critical` | Denied attempt to revoke Primary Owner | Actor, target, security alert flag |
