# GITNEXUS — ADMIN RBAC PERMISSION MATRIX
## Comprehensive Privilege Mapping, Route Protection & Least-Privilege Specifications

**Project:** GitNexus (formerly Hirevoxa)  
**Configuration File:** `server/src/config/permissions.js`  
**Frontend Utility:** `client/src/utils/permissions.js`  

---

## 1. Table-Driven Role Privilege Matrix

| Capability / Resource | Permission Key | Primary Owner | Super Admin | Operations Admin | Recruiter Admin | Support Admin | Analyst (Viewer) |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Governance & Ownership Transfer** | `TRANSFER_OWNERSHIP` |  YES | ❌ NO | ❌ NO | ❌ NO | ❌ NO | ❌ NO |
| **Invite / Revoke Super Admins** | `MANAGE_SUPER_ADMINS` |  YES | ❌ NO | ❌ NO | ❌ NO | ❌ NO | ❌ NO |
| **Platform Settings & Policies** | `VIEW_SETTINGS` / `UPDATE_SETTINGS` |  YES |  YES | ❌ NO | ❌ NO | ❌ NO | ❌ NO |
| **Team Management & Role Assignment**| `MANAGE_TEAM` |  YES |  YES |  YES (Subordinate) | ❌ NO | ❌ NO | ❌ NO |
| **Approval Center Oversight** | `APPROVE_OPERATIONS` |  YES |  YES | ❌ NO | ❌ NO | ❌ NO | ❌ NO |
| **Revenue & Billing Administration** | `VIEW_FINANCIALS` / `MANAGE_BILLING`|  YES |  YES |  YES (View) | ❌ NO | ❌ NO | ❌ NO |
| **Company Verification & Moderation**| `MANAGE_COMPANIES` |  YES |  YES |  YES | ❌ NO | ❌ NO | ❌ NO |
| **Job Moderation & Pipeline** | `MANAGE_JOBS` |  YES |  YES |  YES |  YES | ❌ NO | ❌ NO |
| **Candidate Profiles & Resumes** | `VIEW_CANDIDATES` |  YES |  YES |  YES |  YES | ❌ NO |  YES (Read) |
| **Application & Interview Oversight**| `VIEW_APPLICATIONS` / `VIEW_INTERVIEWS` |  YES |  YES |  YES |  YES | ❌ NO |  YES (Read) |
| **Support Center & Ticket Triage** | `VIEW_SUPPORT_TICKETS` / `MANAGE_SUPPORT`|  YES |  YES |  YES | ❌ NO |  YES | ❌ NO |
| **Email Delivery & Outbox Logs** | `VIEW_EMAIL_MONITORING` |  YES |  YES |  YES | ❌ NO |  YES | ❌ NO |
| **Audit Log Trail Inspection** | `VIEW_AUDIT_LOGS` |  YES |  YES |  YES | ❌ NO | ❌ NO |  YES (Read) |
| **Analytics & Data Exports** | `EXPORT_REPORTS` |  YES |  YES |  YES |  YES | ❌ NO |  YES (Read) |

---

## 2. API Route Protection Architecture

| API Route | HTTP Method | Protected By Middleware | Minimum Privilege Required |
|---|---|---|---|
| `/api/admin/super-admins` | GET | `requireAdmin`, `requirePrimaryOwner` | Primary Owner only |
| `/api/admin/super-admins/invite` | POST | `requireAdmin`, `requirePrimaryOwner` | Primary Owner only + Password Confirmation |
| `/api/admin/super-admins/:id/resend` | POST | `requireAdmin`, `requirePrimaryOwner` | Primary Owner only |
| `/api/admin/super-admins/:id/revoke` | POST | `requireAdmin`, `requirePrimaryOwner` | Primary Owner only + Password Confirmation |
| `/api/admin/super-admins/transfer-ownership` | POST | `requireAdmin`, `requirePrimaryOwner` | Primary Owner only + Password + Confirmation Phrase |
| `/api/admin/team` | GET | `requireAdmin`, `requirePermission(PERMISSIONS.MANAGE_TEAM)` | Operations Admin or higher |
| `/api/admin/team/invite` | POST | `requireAdmin`, `requirePermission(PERMISSIONS.MANAGE_TEAM)` | Operations Admin or higher (Subordinate roles only) |
| `/api/admin/team/:id/role` | PUT | `requireAdmin`, `requirePermission(PERMISSIONS.MANAGE_TEAM)` | Operations Admin or higher |
| `/api/admin/approvals` | GET | `requireAdmin`, `requirePermission(PERMISSIONS.MANAGE_TEAM)` | Operations Admin or higher |
| `/api/admin/approvals/:id/decision` | POST | `requireAdmin`, `requirePermission(PERMISSIONS.APPROVE_OPERATIONS)`| Super Admin or Primary Owner |
| `/api/admin/companies/:id/verify` | POST | `requireAdmin`, `requirePermission(PERMISSIONS.MANAGE_COMPANIES)`| Operations Admin or higher |
| `/api/admin/jobs/:id/moderate` | POST | `requireAdmin`, `requirePermission(PERMISSIONS.MANAGE_JOBS)` | Recruiter Admin or higher |
| `/api/admin/support/tickets/:id` | PUT | `requireAdmin`, `requirePermission(PERMISSIONS.MANAGE_SUPPORT)`| Support Admin or higher |
| `/api/admin/audit-logs` | GET | `requireAdmin`, `requirePermission(PERMISSIONS.VIEW_AUDIT_LOGS)`| Analyst or higher |
| `/api/admin/settings` | GET/PUT | `requireAdmin`, `requirePermission(PERMISSIONS.VIEW_SETTINGS)`| Super Admin or Primary Owner |

---

## 3. Frontend Navigation Routing

In `client/src/layouts/AdminLayout.jsx`, navigation items are dynamically filtered based on live user credentials:
```javascript
const visibleNavItems = navItems.filter((item) => {
  if (item.ownerOnly && !user?.isPrimaryOwner) return false;
  return !item.permission || hasPermission(adminRole, item.permission);
});
```
This ensures subordinate administrators are never presented with navigation links for modules they cannot access, preventing UI confusion while the backend strictly enforces access boundaries.
