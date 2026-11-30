import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Users,
  UserPlus,
  Mail,
  Shield,
  Clock,
  RotateCw,
  Ban,
  CheckCircle,
  AlertTriangle,
  X,
  Search,
  Lock,
  ChevronDown,
  RefreshCw,
  Send
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  ADMIN_ROLES,
  PERMISSIONS,
  hasPermission,
  normalizeAdminRole
} from '../../utils/permissions';

export default function AdminTeamPage() {
  const { user } = useAuth();
  const currentRole = user?.adminRole;

  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showRevokeModal, setShowRevokeModal] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);

  // Email Configuration state
  const [emailStatus, setEmailStatus] = useState(null);

  // Invite Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState(ADMIN_ROLES.OPERATIONS_ADMIN);
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState(null);

  // Role Form
  const [targetNewRole, setTargetNewRole] = useState(ADMIN_ROLES.OPERATIONS_ADMIN);
  const [roleSubmitting, setRoleSubmitting] = useState(false);
  const [roleError, setRoleError] = useState('');

  // Status Form
  const [statusReason, setStatusReason] = useState('');
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState('');

  // Revoke Form
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeSubmitting, setRevokeSubmitting] = useState(false);
  const [revokeError, setRevokeError] = useState('');

  const activeControllerRef = useRef(null);

  // Fetch Team Data
  const fetchTeamData = useCallback(async () => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeControllerRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const [membersRes, invitesRes, emailRes] = await Promise.all([
        apiRequest('/admin/team', { signal: controller.signal }),
        apiRequest('/admin/team/invitations', { signal: controller.signal }),
        apiRequest('/admin/email-status', { signal: controller.signal }).catch(() => null)
      ]);

      setMembers(membersRes.members || membersRes.team || []);
      setInvitations(invitesRes.invitations || []);
      if (emailRes?.emailStatus) {
        setEmailStatus(emailRes.emailStatus);
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Failed to load team management data.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTeamData();
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
  }, [fetchTeamData]);

  // Handle Invite Submission
  const handleInviteSubmit = async (e) => {
    e.preventDefault();
    setInviteSubmitting(true);
    setInviteFeedback(null);

    try {
      const body = {
        email: inviteEmail.trim().toLowerCase(),
        role: inviteRole
      };
      if (inviteRole === ADMIN_ROLES.SUPER_ADMIN) {
        body.confirmPassword = invitePassword;
      }

      const res = await apiRequest('/admin/team/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      // Email Delivery Honesty Check:
      if (res.deliveryStatus === 'blocked') {
        setInviteFeedback({
          type: 'warning',
          message: 'Invitation generated with single-use cryptographic token, but email delivery is blocked (email provider unconfigured in server environment). Configure SMTP or Resend credentials to dispatch emails directly.'
        });
      } else if (res.deliveryStatus === 'failed') {
        setInviteFeedback({
          type: 'error',
          message: `Invitation generated, but email delivery failed: ${res.deliveryError || 'Failed to dispatch email'}.`
        });
      } else {
        setInviteFeedback({
          type: 'success',
          message: `Invitation successfully dispatched to ${inviteEmail}.`
        });
      }

      setInviteEmail('');
      setInvitePassword('');
      fetchTeamData();
    } catch (err) {
      setInviteFeedback({
        type: 'error',
        message: err.message || 'Failed to dispatch invitation.'
      });
    } finally {
      setInviteSubmitting(false);
    }
  };

  // Resend Invitation
  const handleResend = async (id, email) => {
    try {
      const res = await apiRequest(`/admin/team/invitations/${id}/resend`, {
        method: 'POST'
      });
      if (res.deliveryStatus === 'blocked') {
        alert('Email provider not configured; cryptographic token refreshed, but live email delivery is blocked until SMTP or Resend credentials are configured.');
      } else if (res.deliveryStatus === 'failed') {
        alert(`Invitation token refreshed, but email dispatch failed: ${res.deliveryError || 'Check provider configuration'}`);
      } else {
        alert(`Invitation resent to ${email}.`);
      }
      fetchTeamData();
    } catch (err) {
      alert(err.message || 'Failed to resend invitation.');
    }
  };

  // Revoke Invitation
  const handleRevoke = async (id) => {
    if (!window.confirm('Are you sure you want to revoke this invitation? The token will become immediately invalid.')) {
      return;
    }
    try {
      await apiRequest(`/admin/team/invitations/${id}`, { method: 'DELETE' });
      fetchTeamData();
    } catch (err) {
      alert(err.message || 'Failed to revoke invitation.');
    }
  };

  // Handle Role Change Submission
  const handleRoleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedMember) return;
    setRoleSubmitting(true);
    setRoleError('');

    try {
      await apiRequest(`/admin/team/${selectedMember._id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: targetNewRole })
      });
      setShowRoleModal(false);
      setSelectedMember(null);
      fetchTeamData();
    } catch (err) {
      setRoleError(err.message || 'Failed to update administrator role.');
    } finally {
      setRoleSubmitting(false);
    }
  };

  // Handle Status Toggle (Suspend / Reactivate)
  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    if (!selectedMember) return;
    setStatusSubmitting(true);
    setStatusError('');

    const newStatus = selectedMember.status === 'suspended' ? 'active' : 'suspended';

    try {
      await apiRequest(`/admin/team/${selectedMember._id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: newStatus,
          reason: statusReason.trim() || undefined
        })
      });
      setShowStatusModal(false);
      setSelectedMember(null);
      setStatusReason('');
      fetchTeamData();
    } catch (err) {
      setStatusError(err.message || 'Failed to update account status.');
    } finally {
      setStatusSubmitting(false);
    }
  };

  // Handle Dedicated Revoke Access Submission
  const handleRevokeAdminSubmit = async (e) => {
    e.preventDefault();
    if (!selectedMember) return;
    setRevokeSubmitting(true);
    setRevokeError('');

    try {
      await apiRequest(`/admin/team/${selectedMember._id}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: revokeReason.trim() || undefined
        })
      });
      setShowRevokeModal(false);
      setSelectedMember(null);
      setRevokeReason('');
      fetchTeamData();
    } catch (err) {
      setRevokeError(err.message || 'Failed to revoke administrator access.');
    } finally {
      setRevokeSubmitting(false);
    }
  };

  const roleColors = {
    super_admin: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    operations_admin: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
    recruiter: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    support_admin: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    analyst: 'bg-purple-500/10 text-purple-400 border-purple-500/30'
  };

  const filteredMembers = members.filter((m) => {
    const q = searchQuery.toLowerCase();
    return (
      (m.name || '').toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      (m.adminRole || '').toLowerCase().includes(q)
    );
  });

  const canInvite = hasPermission(currentRole, PERMISSIONS.INVITE_ADMIN);
  const canChangeRoles = hasPermission(currentRole, PERMISSIONS.CHANGE_ADMIN_ROLES);
  const canRevoke = hasPermission(currentRole, PERMISSIONS.REVOKE_ADMIN);

  return (
    <div className="space-y-8 font-sans">
      {/* Header and Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#262626] pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-400" />
            <h1 className="text-xl font-bold text-white tracking-wide">Team & Access Management</h1>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Authoritative role assignments, least-privilege boundaries, and cryptographic team invitations.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchTeamData}
            disabled={loading}
            className="p-2 text-zinc-400 hover:text-white bg-[#161616] border border-[#262626] rounded-lg transition-colors cursor-pointer"
            title="Refresh team data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {canInvite && (
            <button
              type="button"
              onClick={() => {
                setInviteFeedback(null);
                setShowInviteModal(true);
              }}
              className="flex items-center gap-2 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs rounded-lg transition-all shadow-lg shadow-emerald-500/10 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Invite Team Member</span>
            </button>
          )}
        </div>
      </div>

      {/* Email Provider Status Banner */}
      {emailStatus && !emailStatus.configured && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <div>
              <span className="font-semibold text-amber-300">Email Delivery Provider Unconfigured:</span>
              <span className="text-zinc-400 ml-1.5">
                Invitations generate valid single-use cryptographic tokens, but delivery is currently blocked. To enable live email dispatch, configure SMTP credentials or Resend API key in server environment variables.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Error state with retry */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchTeamData}
            className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 rounded font-medium transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !members.length && !invitations.length && (
        <div className="py-16 text-center space-y-3">
          <RotateCw className="w-6 h-6 animate-spin mx-auto text-emerald-400" />
          <p className="text-xs text-zinc-400">Loading authorized administrators and pending tokens...</p>
        </div>
      )}

      {/* Active Team Members Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-zinc-400" />
            <h2 className="text-sm font-semibold text-white">Active Administrators</h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 font-mono">
              {filteredMembers.length}
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              placeholder="Filter by name, email, or role..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#141414] border border-[#262626] rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50"
            />
          </div>
        </div>

        <div className="bg-[#111111] border border-[#262626] rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#161616] text-zinc-400 border-b border-[#262626] uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-4">Administrator</th>
                  <th className="py-3 px-4">Role &amp; Permissions</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-4">Provisioned</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626] text-zinc-300">
                {filteredMembers.map((m) => {
                  const normalized = normalizeAdminRole(m.adminRole);
                  const badgeClass = roleColors[normalized] || 'bg-zinc-800 text-zinc-300 border-zinc-700';
                  const currentUserId = user?._id || user?.id;
                  const isSelf = Boolean(currentUserId && String(m._id) === String(currentUserId));

                  return (
                    <tr key={m._id} className="hover:bg-[#151515] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-white flex items-center gap-2">
                          <span>{m.name || 'Platform Administrator'}</span>
                          {isSelf && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono">{m.email}</div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium border ${badgeClass}`}>
                          {normalized || 'super_admin'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        {m.status === 'suspended' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                            Suspended
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            Active
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-zinc-500 font-mono text-[11px]">
                        {m.createdAt ? new Date(m.createdAt).toLocaleDateString() : 'Initial'}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {!isSelf && (
                          <div className="inline-flex items-center gap-2">
                            {canChangeRoles && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMember(m);
                                  setTargetNewRole(normalized || ADMIN_ROLES.OPERATIONS_ADMIN);
                                  setRoleError('');
                                  setShowRoleModal(true);
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
                              >
                                Change Role
                              </button>
                            )}

                            {canRevoke && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMember(m);
                                  setStatusReason('');
                                  setStatusError('');
                                  setShowStatusModal(true);
                                }}
                                className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                                  m.status === 'suspended'
                                    ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border-zinc-700'
                                }`}
                              >
                                {m.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                              </button>
                            )}

                            {canRevoke && m.status !== 'suspended' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMember(m);
                                  setRevokeReason('');
                                  setRevokeError('');
                                  setShowRevokeModal(true);
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition-colors cursor-pointer"
                              >
                                Revoke Access
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {filteredMembers.length === 0 && !loading && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-zinc-500 text-xs">
                      No administrators matching current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Pending Invitations Section */}
      <div className="space-y-4 pt-4 border-t border-[#262626]">
        <div className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-zinc-400" />
          <h2 className="text-sm font-semibold text-white">Pending Cryptographic Invitations</h2>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 font-mono">
            {invitations.length}
          </span>
        </div>

        <div className="bg-[#111111] border border-[#262626] rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#161616] text-zinc-400 border-b border-[#262626] uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-4">Invited Email</th>
                  <th className="py-3 px-4">Designated Role</th>
                  <th className="py-3 px-4">Delivery Status</th>
                  <th className="py-3 px-4">Invited By</th>
                  <th className="py-3 px-4">Expires In</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626] text-zinc-300">
                {invitations.map((inv) => {
                  const badgeClass = roleColors[inv.role] || 'bg-zinc-800 text-zinc-300 border-zinc-700';
                  const isExpired = new Date(inv.expiresAt) <= new Date();

                  return (
                    <tr key={inv._id} className="hover:bg-[#151515] transition-colors">
                      <td className="py-3 px-4 font-mono text-white">{inv.email}</td>

                      <td className="py-3 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium border ${badgeClass}`}>
                          {inv.role}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        {inv.status === 'revoked' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/30">
                            Revoked
                          </span>
                        ) : inv.status === 'accepted' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/30">
                            Accepted
                          </span>
                        ) : inv.deliveryStatus === 'delivered' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            <CheckCircle className="w-3 h-3" />
                            Delivered
                          </span>
                        ) : inv.deliveryStatus === 'failed' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/30" title={inv.deliveryError || 'Dispatch failed'}>
                            <AlertTriangle className="w-3 h-3" />
                            Failed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/30" title="Email provider unconfigured; token pending">
                            <Clock className="w-3 h-3" />
                            Pending (Unsent)
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-zinc-400 font-mono text-[11px]">
                        {inv.inviterEmail || 'Super Admin'}
                      </td>

                      <td className="py-3 px-4 font-mono text-[11px]">
                        {isExpired ? (
                          <span className="text-rose-400 font-medium">Expired</span>
                        ) : (
                          <span className="text-amber-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(inv.expiresAt).toLocaleDateString()}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {canInvite && (
                            <button
                              type="button"
                              onClick={() => handleResend(inv._id, inv.email)}
                              className="px-2.5 py-1 text-[11px] font-medium rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
                            >
                              Resend
                            </button>
                          )}
                          {canRevoke && (
                            <button
                              type="button"
                              onClick={() => handleRevoke(inv._id)}
                              className="px-2.5 py-1 text-[11px] font-medium rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition-colors cursor-pointer"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {invitations.length === 0 && !loading && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-zinc-500 text-xs">
                      No active pending invitations.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Invite Member Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowInviteModal(false)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 mb-4 text-emerald-400">
              <UserPlus className="w-5 h-5" />
              <h3 className="text-base font-bold text-white">Invite Administrator</h3>
            </div>

            {emailStatus && !emailStatus.configured && !inviteFeedback && (
              <div className="p-3 rounded-lg text-[11px] mb-4 flex items-start gap-2 bg-amber-500/10 border border-amber-500/20 text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span className="leading-relaxed">
                  Notice: Email provider is currently unconfigured. Creating this invitation generates a valid single-use cryptographic token, but email dispatch will remain blocked until SMTP or Resend credentials are configured in server settings.
                </span>
              </div>
            )}

            {inviteFeedback && (
              <div
                className={`p-3 rounded-lg text-xs mb-4 flex items-start gap-2 ${
                  inviteFeedback.type === 'warning'
                    ? 'bg-amber-500/10 border border-amber-500/30 text-amber-300'
                    : inviteFeedback.type === 'error'
                    ? 'bg-rose-500/10 border border-rose-500/30 text-rose-300'
                    : 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{inviteFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handleInviteSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Corporate Email Address <span className="text-rose-400">*</span>
                </label>
                <input
                  type="email"
                  required
                  placeholder="admin@gitnexus.internal"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full bg-[#1A1A1A] border border-[#2D2D2D] rounded-lg px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Administrative Role <span className="text-rose-400">*</span>
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full bg-[#1A1A1A] border border-[#2D2D2D] rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value={ADMIN_ROLES.SUPER_ADMIN}>Super Admin (Full Platform Control)</option>
                  <option value={ADMIN_ROLES.OPERATIONS_ADMIN}>Operations Admin (Operational Management)</option>
                  <option value={ADMIN_ROLES.RECRUITER}>Recruiter (Hiring &amp; Job Oversight)</option>
                  <option value={ADMIN_ROLES.SUPPORT_ADMIN}>Support Admin (Ticketing &amp; Basic View)</option>
                  <option value={ADMIN_ROLES.ANALYST}>Analyst (Read-Only Dashboards &amp; CSV)</option>
                </select>
              </div>

              {inviteRole === ADMIN_ROLES.SUPER_ADMIN && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg space-y-2">
                  <div className="flex items-center gap-1.5 text-amber-400 text-xs font-medium">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Super Admin Elevation Requires Re-Authentication</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Confirm your current Super Admin password to dispatch an invitation with root privileges:
                  </p>
                  <input
                    type="password"
                    required
                    placeholder="Enter your current password"
                    value={invitePassword}
                    onChange={(e) => setInvitePassword(e.target.value)}
                    className="w-full bg-[#181818] border border-amber-500/40 rounded px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="px-3.5 py-2 text-xs text-zinc-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviteSubmitting}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{inviteSubmitting ? 'Creating Token...' : 'Send Invitation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Role Change Modal */}
      {showRoleModal && selectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowRoleModal(false)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-2">Modify Administrator Role</h3>
            <p className="text-xs text-zinc-400 mb-4">
              Updating role for <span className="font-mono text-emerald-400">{selectedMember.email}</span>.
            </p>

            {roleError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs mb-4">
                {roleError}
              </div>
            )}

            <form onSubmit={handleRoleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">New Role Assignment</label>
                <select
                  value={targetNewRole}
                  onChange={(e) => setTargetNewRole(e.target.value)}
                  className="w-full bg-[#1A1A1A] border border-[#2D2D2D] rounded-lg px-3.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value={ADMIN_ROLES.SUPER_ADMIN}>Super Admin (Full Platform Control)</option>
                  <option value={ADMIN_ROLES.OPERATIONS_ADMIN}>Operations Admin (Operational Management)</option>
                  <option value={ADMIN_ROLES.RECRUITER}>Recruiter (Hiring Oversight)</option>
                  <option value={ADMIN_ROLES.SUPPORT_ADMIN}>Support Admin (Ticketing)</option>
                  <option value={ADMIN_ROLES.ANALYST}>Analyst (Read-Only)</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRoleModal(false)}
                  className="px-3.5 py-2 text-xs text-zinc-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={roleSubmitting}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {roleSubmitting ? 'Updating...' : 'Save Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Suspend / Reactivate Modal */}
      {showStatusModal && selectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowStatusModal(false)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-white mb-2">
              {selectedMember.status === 'suspended' ? 'Reactivate Administrator' : 'Suspend Administrator'}
            </h3>
            <p className="text-xs text-zinc-400 mb-4">
              Target account: <span className="font-mono text-zinc-200">{selectedMember.email}</span>
            </p>

            {statusError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs mb-4">
                {statusError}
              </div>
            )}

            <form onSubmit={handleStatusSubmit} className="space-y-4">
              {selectedMember.status !== 'suspended' && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Reason for Suspension <span className="text-rose-400">*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Provide reason for account suspension (recorded in audit log)..."
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    className="w-full bg-[#1A1A1A] border border-[#2D2D2D] rounded-lg p-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStatusModal(false)}
                  className="px-3.5 py-2 text-xs text-zinc-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusSubmitting}
                  className={`px-4 py-2 font-semibold text-xs rounded-lg transition-colors disabled:opacity-50 cursor-pointer ${
                    selectedMember.status === 'suspended'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-black'
                      : 'bg-rose-500 hover:bg-rose-400 text-white'
                  }`}
                >
                  {statusSubmitting
                    ? 'Processing...'
                    : selectedMember.status === 'suspended'
                    ? 'Confirm Reactivation'
                    : 'Confirm Suspension'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revoke Administrator Access Modal */}
      {showRevokeModal && selectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowRevokeModal(false)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 mb-2 text-rose-400">
              <Ban className="w-5 h-5" />
              <h3 className="text-base font-bold text-white">Revoke Administrator Access</h3>
            </div>
            <p className="text-xs text-zinc-400 mb-4">
              Revoking access for <span className="font-mono text-zinc-200">{selectedMember.email}</span> will immediately suspend this account and terminate all active sessions across all devices.
            </p>

            {revokeError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs mb-4">
                {revokeError}
              </div>
            )}

            <form onSubmit={handleRevokeAdminSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Reason for Revocation <span className="text-rose-400">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="State reason for revoking administrative access (recorded in immutable audit log)..."
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  className="w-full bg-[#1A1A1A] border border-[#2D2D2D] rounded-lg p-3 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRevokeModal(false)}
                  className="px-3.5 py-2 text-xs text-zinc-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={revokeSubmitting}
                  className="px-4 py-2 bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {revokeSubmitting ? 'Revoking Access...' : 'Confirm Revoke Access'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

