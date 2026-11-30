import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield,
  Crown,
  UserPlus,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Mail,
  Ban,
  ArrowRightLeft,
  X,
  Copy,
  Check,
  Calendar,
  KeyRound,
  History
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export default function AdminSuperAdminsPage() {
  const { user: currentUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState({ text: '', type: '' });

  const [primaryOwner, setPrimaryOwner] = useState(null);
  const [superAdmins, setSuperAdmins] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  // Modals
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showRevokeModal, setShowRevokeModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [selectedAdmin, setSelectedAdmin] = useState(null);

  // Invite Form
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteResult, setInviteResult] = useState(null);
  const [copied, setCopied] = useState(false);

  // Revoke Form
  const [revokePassword, setRevokePassword] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeSubmitting, setRevokeSubmitting] = useState(false);

  // Transfer Ownership Form
  const [successorId, setSuccessorId] = useState('');
  const [transferPassword, setTransferPassword] = useState('');
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [transferSubmitting, setTransferSubmitting] = useState(false);

  // Action loading indicators
  const [resendingId, setResendingId] = useState(null);
  const [cancelingInviteId, setCancelingInviteId] = useState(null);

  const isCurrentUserPrimaryOwner = Boolean(currentUser?.isPrimaryOwner);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getSuperAdmins();
      if (res.success) {
        setPrimaryOwner(res.primaryOwner || null);
        setSuperAdmins(res.superAdmins || []);
        setInvitations(res.invitations || []);
        setAuditLogs(res.auditLogs || []);
      }
    } catch (err) {
      setError(err.message || 'Failed to load Super Admin governance data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Handle Invite
  const handleInviteSubmit = async (e) => {
    e.preventDefault();
    setInviteSubmitting(true);
    setFeedback({ text: '', type: '' });
    try {
      const res = await api.inviteSuperAdmin({
        name: inviteName,
        email: inviteEmail,
        ownerPassword: invitePassword
      });
      if (res.success) {
        setInviteResult(res);
        setFeedback({ text: res.message || 'Super Admin invitation created.', type: 'success' });
        await fetchData();
      }
    } catch (err) {
      setFeedback({ text: err.message || 'Failed to dispatch invitation.', type: 'error' });
    } finally {
      setInviteSubmitting(false);
    }
  };

  const resetInviteModal = () => {
    setShowInviteModal(false);
    setInviteName('');
    setInviteEmail('');
    setInvitePassword('');
    setInviteResult(null);
    setCopied(false);
  };

  // Handle Resend
  const handleResend = async (id) => {
    setResendingId(id);
    setFeedback({ text: '', type: '' });
    try {
      const res = await api.resendSuperAdminInvitation(id);
      if (res.success) {
        setFeedback({ text: res.message || 'Invitation refreshed with new token.', type: 'success' });
        await fetchData();
      }
    } catch (err) {
      setFeedback({ text: err.message || 'Failed to resend invitation.', type: 'error' });
    } finally {
      setResendingId(null);
    }
  };

  // Handle Revoke Invitation
  const handleRevokeInvitation = async (id) => {
    setCancelingInviteId(id);
    setFeedback({ text: '', type: '' });
    try {
      const res = await api.revokeSuperAdminInvitation(id);
      if (res.success) {
        setFeedback({ text: res.message || 'Invitation revoked.', type: 'success' });
        await fetchData();
      }
    } catch (err) {
      setFeedback({ text: err.message || 'Failed to revoke invitation.', type: 'error' });
    } finally {
      setCancelingInviteId(null);
    }
  };

  // Handle Revoke Super Admin Access
  const handleRevokeAdminSubmit = async (e) => {
    e.preventDefault();
    if (!selectedAdmin) return;
    setRevokeSubmitting(true);
    setFeedback({ text: '', type: '' });
    try {
      const res = await api.revokeSuperAdminAccess(selectedAdmin.id || selectedAdmin._id, {
        ownerPassword: revokePassword,
        reason: revokeReason
      });
      if (res.success) {
        setFeedback({ text: res.message || 'Super Admin access revoked.', type: 'success' });
        setShowRevokeModal(false);
        setSelectedAdmin(null);
        setRevokePassword('');
        setRevokeReason('');
        await fetchData();
      }
    } catch (err) {
      setFeedback({ text: err.message || 'Failed to revoke Super Admin access.', type: 'error' });
    } finally {
      setRevokeSubmitting(false);
    }
  };

  // Handle Transfer Platform Ownership
  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    setTransferSubmitting(true);
    setFeedback({ text: '', type: '' });
    try {
      const res = await api.transferPlatformOwnership({
        successorId,
        ownerPassword: transferPassword,
        confirmationPhrase
      });
      if (res.success) {
        setFeedback({ text: res.message || 'Ownership transferred successfully.', type: 'success' });
        setShowTransferModal(false);
        setSuccessorId('');
        setTransferPassword('');
        setConfirmationPhrase('');
        await fetchData();
      }
    } catch (err) {
      setFeedback({ text: err.message || 'Failed to transfer ownership.', type: 'error' });
    } finally {
      setTransferSubmitting(false);
    }
  };

  const handleCopyLink = (url) => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="flex flex-col items-center gap-3 text-zinc-400">
          <RefreshCw className="w-8 h-8 animate-spin text-amber-400" />
          <p className="text-sm font-medium">Verifying platform ownership and loading Super Admins...</p>
        </div>
      </div>
    );
  }

  // Access check for non-primary owners
  if (error && error.includes('Primary Owner')) {
    return (
      <div className="max-w-3xl space-y-6">
        <div className="p-6 bg-[#141414] border border-amber-500/30 rounded-2xl space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Primary Owner Authorization Required</h2>
            <p className="text-sm text-zinc-400 mt-1">
              Super Admin Management is restricted exclusively to the platform Primary Owner. Additional Super Admins and subordinate administrators cannot view or modify ownership hierarchies.
            </p>
          </div>
          <div className="pt-2 text-xs text-zinc-500">
            Signed in as: <span className="text-zinc-300 font-medium">{currentUser?.email}</span> ({currentUser?.adminRole})
          </div>
        </div>
      </div>
    );
  }

  const additionalSuperAdmins = superAdmins.filter((a) => !a.isPrimaryOwner);
  const eligibleSuccessors = additionalSuperAdmins.filter((a) => a.status === 'active');

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2.5">
            <Crown className="w-6 h-6 text-amber-400" />
            <span>Super Admin Management & Governance</span>
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Authoritative platform ownership hierarchy, additional Super Admin appointments, and cryptographic invitations.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchData}
            className="p-2 text-zinc-400 hover:text-white rounded-lg border border-[#262626] bg-[#141414] hover:bg-[#1E1E1E] transition-colors"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          {isCurrentUserPrimaryOwner && (
            <>
              <button
                type="button"
                onClick={() => setShowInviteModal(true)}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-black font-semibold text-xs rounded-xl shadow-lg shadow-amber-500/10 transition-all cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Invite Super Admin</span>
              </button>
              {eligibleSuccessors.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowTransferModal(true)}
                  className="flex items-center gap-2 px-3.5 py-2 bg-[#1A1A1A] hover:bg-[#222222] text-amber-300 border border-amber-500/30 text-xs rounded-xl transition-all cursor-pointer font-medium"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 text-amber-400" />
                  <span>Transfer Ownership</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {feedback.text && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center gap-2.5 ${feedback.type === 'success'
            ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
            : 'bg-rose-500/10 text-rose-300 border border-rose-500/30'
            }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* SECTION 1: PRIMARY OWNER IDENTITY CARD */}
      <div className="bg-gradient-to-br from-[#1C1810] to-[#121212] border-2 border-amber-500/40 rounded-2xl p-6 relative overflow-hidden shadow-xl">
        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shadow-inner">
              <Crown className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-bold text-white">
                  {primaryOwner?.name || 'Platform Primary Owner'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wider uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  Primary Owner
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  Active
                </span>
              </div>
              <p className="text-xs text-zinc-300 font-mono mt-1">{primaryOwner?.email || 'N/A'}</p>
              <p className="text-[11px] text-zinc-400 mt-2 max-w-xl">
                Ultimate platform authority. Holds exclusive privileges to invite Additional Super Admins, revoke administrative access, and transfer platform ownership. Cannot be demoted or suspended.
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs text-zinc-400 border-t sm:border-t-0 pt-3 sm:pt-0 border-zinc-800">
            <div className="flex sm:justify-end items-center gap-1.5 text-zinc-300">
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>Full Platform Privileges</span>
            </div>
            <div className="flex sm:justify-end items-center gap-1.5 text-zinc-500 mt-1">
              <Calendar className="w-3 h-3" />
              <span>
                Owner since {primaryOwner?.createdAt ? new Date(primaryOwner.createdAt).toLocaleDateString() : 'Initial Bootstrap'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: ADDITIONAL SUPER ADMINS */}
      <div className="bg-[#141414] border border-[#262626] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-[#222222] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              <span>Additional Super Administrators</span>
              <span className="ml-2 px-2 py-0.5 rounded-md text-[10px] bg-zinc-800 text-zinc-300">
                {additionalSuperAdmins.length}
              </span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Administrators with full operational oversight. Cannot modify Primary Owner or invite further Super Admins.
            </p>
          </div>
        </div>

        {additionalSuperAdmins.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Shield className="w-10 h-10 text-zinc-600 mx-auto" />
            <p className="text-sm font-medium text-zinc-300">No Additional Super Admins Appointed</p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Only the Primary Owner currently holds Super Admin privileges. Use "Invite Super Admin" above to securely appoint additional platform leaders.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-[#181818] text-zinc-400 uppercase tracking-wider text-[10px] border-b border-[#222222]">
                <tr>
                  <th className="py-3 px-5">Administrator</th>
                  <th className="py-3 px-5">Role Level</th>
                  <th className="py-3 px-5">Account Status</th>
                  <th className="py-3 px-5">Appointed Date</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202020]">
                {additionalSuperAdmins.map((admin) => (
                  <tr key={admin.id || admin._id} className="hover:bg-[#1A1A1A] transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-white">{admin.name}</div>
                      <div className="text-zinc-400 font-mono text-[11px]">{admin.email}</div>
                    </td>
                    <td className="py-3.5 px-5">
                      <span className="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        Super Admin
                      </span>
                    </td>
                    <td className="py-3.5 px-5">
                      {admin.status === 'active' ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                          Suspended
                        </span>
                      )}
                      {admin.suspendedReason && (
                        <div className="text-[10px] text-rose-400 mt-1 max-w-xs truncate" title={admin.suspendedReason}>
                          {admin.suspendedReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-zinc-400">
                      {new Date(admin.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      {isCurrentUserPrimaryOwner && admin.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAdmin(admin);
                            setShowRevokeModal(true);
                          }}
                          className="px-3 py-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-lg text-[11px] font-medium transition-colors cursor-pointer"
                        >
                          Revoke Access
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION 3: INVITATIONS QUEUE */}
      <div className="bg-[#141414] border border-[#262626] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-[#222222] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-amber-400" />
              <span>Super Admin Invitations</span>
              <span className="ml-2 px-2 py-0.5 rounded-md text-[10px] bg-zinc-800 text-zinc-300">
                {invitations.length}
              </span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Cryptographically hashed single-use invitation tokens with 48-hour expiration.
            </p>
          </div>
        </div>

        {invitations.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            No active or past Super Admin invitations on record.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-[#181818] text-zinc-400 uppercase tracking-wider text-[10px] border-b border-[#222222]">
                <tr>
                  <th className="py-3 px-5">Recipient Email</th>
                  <th className="py-3 px-5">Status</th>
                  <th className="py-3 px-5">Sent At</th>
                  <th className="py-3 px-5">Expires At</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202020]">
                {invitations.map((inv) => {
                  const isExpired = new Date(inv.expiresAt) < new Date();

                  return (
                    <tr key={inv._id || inv.id} className="hover:bg-[#1A1A1A] transition-colors">
                      <td className="py-3 px-5 font-mono text-white text-xs">{inv.email}</td>
                      <td className="py-3 px-5">
                        {inv.status === 'accepted' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            Accepted
                          </span>
                        ) : inv.status === 'revoked' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] bg-zinc-800 text-zinc-400 border border-zinc-700">
                            Revoked
                          </span>
                        ) : isExpired ? (
                          <span className="px-2 py-0.5 rounded text-[10px] bg-rose-500/10 text-rose-400 border border-rose-500/30">
                            Expired
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/30">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-zinc-400">
                        {new Date(inv.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-5 text-zinc-400">
                        {new Date(inv.expiresAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-5 text-right space-x-2">
                        {isCurrentUserPrimaryOwner && inv.status !== 'accepted' && (
                          <>
                            <button
                              type="button"
                              disabled={resendingId === (inv._id || inv.id)}
                              onClick={() => handleResend(inv._id || inv.id)}
                              className="px-2.5 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded text-[10px] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {resendingId === (inv._id || inv.id) ? 'Resending...' : 'Resend'}
                            </button>
                            {inv.status === 'pending' && (
                              <button
                                type="button"
                                disabled={cancelingInviteId === (inv._id || inv.id)}
                                onClick={() => handleRevokeInvitation(inv._id || inv.id)}
                                className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded text-[10px] transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {cancelingInviteId === (inv._id || inv.id) ? 'Revoking...' : 'Revoke'}
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SECTION 4: GOVERNANCE AUDIT LOG */}
      <div className="bg-[#141414] border border-[#262626] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-5 border-b border-[#222222] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-400" />
              <span>Super Admin Governance Audit Trail</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Append-only cryptographic record of all appointments, revocations, and ownership transitions.
            </p>
          </div>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            No Super Admin governance audit records found.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-[#181818] text-zinc-400 uppercase tracking-wider text-[10px] border-b border-[#222222] sticky top-0">
                <tr>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Actor</th>
                  <th className="py-2.5 px-4">Outcome</th>
                  <th className="py-2.5 px-4">Reason / Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#202020]">
                {auditLogs.map((log, idx) => (
                  <tr key={log._id || idx} className="hover:bg-[#181818]">
                    <td className="py-2 px-4 text-zinc-400 text-[11px]">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2 px-4 font-mono font-medium text-white text-[11px]">
                      {log.action}
                    </td>
                    <td className="py-2 px-4 text-zinc-300 text-[11px]">{log.actorEmail}</td>
                    <td className="py-2 px-4">
                      {log.outcome === 'success' ? (
                        <span className="text-emerald-400 font-semibold text-[10px]">SUCCESS</span>
                      ) : (
                        <span className="text-rose-400 font-semibold text-[10px]">DENIED</span>
                      )}
                    </td>
                    <td className="py-2 px-4 text-zinc-400 text-[11px] max-w-sm truncate" title={log.reason}>
                      {log.reason || 'Operational governance action recorded.'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL 1: INVITE SUPER ADMIN */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#161616] border border-[#2A2A2A] rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-2xl relative">
            <button
              type="button"
              onClick={resetInviteModal}
              className="absolute top-5 right-5 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Invite Additional Super Admin</h3>
                <p className="text-xs text-zinc-400 mt-0.5">Primary Owner authorization required</p>
              </div>
            </div>

            {inviteResult ? (
              <div className="space-y-4 pt-2">
                <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>{inviteResult.message}</span>
                </div>

                {inviteResult.inviteUrl && (
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-zinc-300 block">
                      Single-Use Cryptographic Invitation Link:
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={inviteResult.inviteUrl}
                        className="w-full bg-[#111111] border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-200 font-mono select-all"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyLink(inviteResult.inviteUrl)}
                        className="px-3 py-2 bg-amber-500 text-black font-semibold text-xs rounded-lg flex items-center gap-1.5 shrink-0 hover:bg-amber-400 cursor-pointer"
                      >
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      The token fragment never touches server logs. Recipient sets their own password upon redemption. Expires in 48 hours.
                    </p>
                  </div>
                )}

                <div className="pt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={resetInviteModal}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs rounded-xl font-medium cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form noValidate onSubmit={handleInviteSubmit} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300 block">Administrator Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Elena Rostova"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    className="w-full bg-[#1F1F1F] border border-[#333333] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-300 block">Administrator Email</label>
                  <input
                    type="email"
                    required
                    placeholder="leader@company.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="w-full bg-[#1F1F1F] border border-[#333333] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1 pt-2 border-t border-[#262626]">
                  <label className="text-xs font-medium text-amber-300 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Primary Owner Password Confirmation</span>
                  </label>
                  <p className="text-[11px] text-zinc-500">
                    Re-enter your password to authorize appointing an additional platform Super Admin.
                  </p>
                  <input
                    type="password"
                    required
                    placeholder="••••••••••••"
                    value={invitePassword}
                    onChange={(e) => setInvitePassword(e.target.value)}
                    className="w-full bg-[#1F1F1F] border border-[#333333] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="pt-4 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={resetInviteModal}
                    className="px-4 py-2 bg-transparent hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={inviteSubmitting || !inviteEmail || !invitePassword}
                    className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-black font-semibold text-xs rounded-xl shadow-lg shadow-amber-500/20 disabled:opacity-50 transition-all cursor-pointer"
                  >
                    {inviteSubmitting ? 'Generating Invitation...' : 'Send Invitation'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL 2: REVOKE SUPER ADMIN ACCESS */}
      {showRevokeModal && selectedAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#161616] border border-[#2A2A2A] rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl relative">
            <button
              type="button"
              onClick={() => {
                setShowRevokeModal(false);
                setSelectedAdmin(null);
                setRevokePassword('');
                setRevokeReason('');
              }}
              className="absolute top-5 right-5 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
                <Ban className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Revoke Super Admin Access</h3>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono">{selectedAdmin.email}</p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Revoking access will immediately suspend this administrator's account and bump their token version, invalidating all active sessions.
            </p>

            <form noValidate onSubmit={handleRevokeAdminSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300 block">Revocation Reason</label>
                <input
                  type="text"
                  placeholder="e.g. Departed organization"
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  className="w-full bg-[#1F1F1F] border border-[#333333] rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-rose-400 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Primary Owner Password Confirmation</span>
                </label>
                <input
                  type="password"
                  required
                  placeholder="••••••••••••"
                  value={revokePassword}
                  onChange={(e) => setRevokePassword(e.target.value)}
                  className="w-full bg-[#1F1F1F] border border-[#333333] rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowRevokeModal(false);
                    setSelectedAdmin(null);
                    setRevokePassword('');
                    setRevokeReason('');
                  }}
                  className="px-4 py-2 bg-transparent hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={revokeSubmitting || !revokePassword}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs rounded-xl disabled:opacity-50 transition-all cursor-pointer shadow-lg shadow-rose-600/20"
                >
                  {revokeSubmitting ? 'Revoking...' : 'Confirm Revocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: TRANSFER PLATFORM OWNERSHIP */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#181410] border-2 border-amber-500/40 rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-2xl relative">
            <button
              type="button"
              onClick={() => {
                setShowTransferModal(false);
                setSuccessorId('');
                setTransferPassword('');
                setConfirmationPhrase('');
              }}
              className="absolute top-5 right-5 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
                <ArrowRightLeft className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Transfer Platform Primary Ownership</h3>
                <p className="text-xs text-amber-300 mt-0.5">High-Security Administrative Procedure</p>
              </div>
            </div>

            <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-200 leading-relaxed">
              <strong>Warning:</strong> You are transferring ultimate platform authority to another Super Admin. Once transferred, you will become an Additional Super Admin and will no longer be able to manage platform ownership without the new owner's authorization.
            </div>

            <form noValidate onSubmit={handleTransferSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300 block">Select Successor Super Admin</label>
                <select
                  required
                  value={successorId}
                  onChange={(e) => setSuccessorId(e.target.value)}
                  className="w-full bg-[#1F1F1F] border border-[#333333] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="">-- Choose active Super Admin --</option>
                  {eligibleSuccessors.map((admin) => (
                    <option key={admin.id || admin._id} value={admin.id || admin._id}>
                      {admin.name} ({admin.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-300 block">
                  Type <span className="font-mono text-amber-400 select-all">CONFIRM_TRANSFER_PLATFORM_OWNERSHIP</span> to confirm:
                </label>
                <input
                  type="text"
                  required
                  placeholder="CONFIRM_TRANSFER_PLATFORM_OWNERSHIP"
                  value={confirmationPhrase}
                  onChange={(e) => setConfirmationPhrase(e.target.value)}
                  className="w-full bg-[#1F1F1F] border border-[#333333] rounded-xl px-3.5 py-2 text-xs text-white font-mono placeholder-zinc-600 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-amber-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Primary Owner Password</span>
                </label>
                <input
                  type="password"
                  required
                  placeholder="••••••••••••"
                  value={transferPassword}
                  onChange={(e) => setTransferPassword(e.target.value)}
                  className="w-full bg-[#1F1F1F] border border-[#333333] rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowTransferModal(false);
                    setSuccessorId('');
                    setTransferPassword('');
                    setConfirmationPhrase('');
                  }}
                  className="px-4 py-2 bg-transparent hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    transferSubmitting ||
                    !successorId ||
                    !transferPassword ||
                    confirmationPhrase !== 'CONFIRM_TRANSFER_PLATFORM_OWNERSHIP'
                  }
                  className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-black font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 disabled:opacity-40 transition-all cursor-pointer"
                >
                  {transferSubmitting ? 'Transferring Authority...' : 'Confirm Ownership Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
