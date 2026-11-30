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
  Send,
  Copy,
  Check,
  Share2,
  Link2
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
  const [showShareModal, setShowShareModal] = useState(false);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showRevokeModal, setShowRevokeModal] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);

  // Invitation filtering & session-only link cache (never persisted to storage)
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteStatusFilter, setInviteStatusFilter] = useState('all');
  const [sessionInviteLinks, setSessionInviteLinks] = useState({});
  const [shareModalData, setShareModalData] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [tableCopiedId, setTableCopiedId] = useState('');
  const [successToast, setSuccessToast] = useState('');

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
      const [membersRes, invitesRes] = await Promise.all([
        apiRequest('/admin/team', { signal: controller.signal }),
        apiRequest('/admin/invitations', { signal: controller.signal })
      ]);

      setMembers(membersRes.members || membersRes.team || []);
      setInvitations(invitesRes.invitations || []);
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

  const copyToClipboard = async (url, onSuccess) => {
    try {
      await navigator.clipboard.writeText(url);
      onSuccess?.();
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      onSuccess?.();
    }
  };

  const buildWhatsAppShareUrl = (inviteUrl) => {
    const message = [
      'You have been invited to join HireVoxa as an administrator.',
      '',
      'Please use the following secure invitation link to activate your account and create your password:',
      '',
      inviteUrl,
      '',
      'This invitation expires in 24 hours.'
    ].join('\n');
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  };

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

      const res = await apiRequest('/admin/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      const createdId = res.invitation?.id || res.invitation?._id;
      if (createdId && res.inviteUrl) {
        setSessionInviteLinks((prev) => ({ ...prev, [String(createdId)]: res.inviteUrl }));
      }

      setShareModalData({
        email: res.invitation?.email || body.email,
        role: res.invitation?.role || body.role,
        expiresAt: res.invitation?.expiresAt,
        inviteUrl: res.inviteUrl
      });
      setCopiedLink(false);
      setShowInviteModal(false);
      setShowShareModal(true);
      setSuccessToast(`Invitation link generated for ${res.invitation?.email || body.email}.`);
      setTimeout(() => setSuccessToast(''), 5000);

      setInviteEmail('');
      setInvitePassword('');
      fetchTeamData();
    } catch (err) {
      setInviteFeedback({
        type: 'error',
        message: err.message || 'Failed to generate invitation.'
      });
    } finally {
      setInviteSubmitting(false);
    }
  };

  // Generate Replacement Invitation Link
  const handleReplaceInvitation = async (id) => {
    setError('');
    try {
      const res = await apiRequest(`/admin/invitations/${id}/replace`, {
        method: 'POST'
      });
      const invId = res.invitation?.id || res.invitation?._id || id;
      if (res.inviteUrl) {
        setSessionInviteLinks((prev) => ({ ...prev, [String(invId)]: res.inviteUrl }));
      }
      setShareModalData({
        email: res.invitation?.email,
        role: res.invitation?.role,
        expiresAt: res.invitation?.expiresAt,
        inviteUrl: res.inviteUrl
      });
      setCopiedLink(false);
      setShowShareModal(true);
      setSuccessToast(`Replacement invitation link generated for ${res.invitation?.email}.`);
      setTimeout(() => setSuccessToast(''), 5000);
      fetchTeamData();
    } catch (err) {
      setError(err.message || 'Failed to generate replacement invitation.');
    }
  };

  // Revoke Invitation
  const handleRevoke = async (id) => {
    if (!window.confirm('Are you sure you want to revoke this invitation? The link will become immediately invalid.')) {
      return;
    }
    try {
      await apiRequest(`/admin/invitations/${id}/revoke`, { method: 'POST' });
      setSessionInviteLinks((prev) => {
        const next = { ...prev };
        delete next[String(id)];
        return next;
      });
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

      {/* Success Notification Toast */}
      {successToast && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{successToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessToast('')}
            className="text-emerald-400 hover:text-emerald-200 p-0.5"
          >
            <X className="w-4 h-4" />
          </button>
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

      {/* Invitations Management Section */}
      <div className="space-y-4 pt-4 border-t border-[#262626]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">Administrator Invitations</h2>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 font-mono">
              {invitations.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Search invitations by email..."
                value={inviteSearch}
                onChange={(e) => setInviteSearch(e.target.value)}
                className="bg-[#141414] border border-[#262626] rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={inviteStatusFilter}
              onChange={(e) => setInviteStatusFilter(e.target.value)}
              className="bg-[#141414] border border-[#262626] rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="expired">Expired</option>
              <option value="revoked">Revoked</option>
            </select>
          </div>
        </div>

        <div className="bg-[#111111] border border-[#262626] rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#161616] text-zinc-400 border-b border-[#262626] uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Invited By</th>
                  <th className="py-3 px-4">Created At</th>
                  <th className="py-3 px-4">Expires At</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626] text-zinc-300">
                {invitations
                  .filter((inv) => {
                    const q = inviteSearch.trim().toLowerCase();
                    if (q && !(inv.email || '').toLowerCase().includes(q)) return false;
                    const isExpired =
                      (inv.status === 'pending' || inv.status === 'delivered') &&
                      new Date(inv.expiresAt) <= new Date();
                    const effectiveStatus = isExpired ? 'expired' : (inv.status === 'delivered' ? 'pending' : inv.status);
                    if (inviteStatusFilter !== 'all' && effectiveStatus !== inviteStatusFilter) return false;
                    return true;
                  })
                  .map((inv) => {
                    const invId = String(inv._id || inv.id);
                    const badgeClass = roleColors[inv.role] || 'bg-zinc-800 text-zinc-300 border-zinc-700';
                    const isExpired =
                      (inv.status === 'pending' || inv.status === 'delivered') &&
                      new Date(inv.expiresAt) <= new Date();
                    const effectiveStatus = isExpired ? 'expired' : (inv.status === 'delivered' ? 'pending' : inv.status);
                    const sessionUrl = sessionInviteLinks[invId];

                    return (
                      <tr key={invId} className="hover:bg-[#151515] transition-colors">
                        <td className="py-3 px-4 font-mono text-white">{inv.email}</td>

                        <td className="py-3 px-4">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium border ${badgeClass}`}>
                            {inv.role}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-zinc-400 font-mono text-[11px]">
                          {inv.inviterEmail || 'Super Admin'}
                        </td>

                        <td className="py-3 px-4 text-zinc-400 font-mono text-[11px]">
                          {inv.createdAt ? new Date(inv.createdAt).toLocaleString() : '—'}
                        </td>

                        <td className="py-3 px-4 font-mono text-[11px]">
                          {inv.expiresAt ? new Date(inv.expiresAt).toLocaleString() : '—'}
                        </td>

                        <td className="py-3 px-4">
                          {effectiveStatus === 'revoked' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/30">
                              Revoked
                            </span>
                          ) : effectiveStatus === 'accepted' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                              <CheckCircle className="w-3 h-3" />
                              Accepted
                            </span>
                          ) : effectiveStatus === 'expired' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-400 border border-zinc-700">
                              Expired
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/30">
                              <Clock className="w-3 h-3" />
                              Pending
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {effectiveStatus === 'pending' && sessionUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  copyToClipboard(sessionUrl, () => {
                                    setTableCopiedId(invId);
                                    setTimeout(() => setTableCopiedId(''), 2000);
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 transition-colors cursor-pointer"
                              >
                                {tableCopiedId === invId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                <span>{tableCopiedId === invId ? 'Copied' : 'Copy Link'}</span>
                              </button>
                            )}
                            {canInvite && (effectiveStatus === 'pending' || effectiveStatus === 'expired') && (
                              <button
                                type="button"
                                onClick={() => handleReplaceInvitation(invId)}
                                className="px-2.5 py-1 text-[11px] font-medium rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
                                title="Generate a replacement invitation link (invalidates previous token)"
                              >
                                {effectiveStatus === 'expired' ? 'Generate Replacement' : 'Replace Link'}
                              </button>
                            )}
                            {canRevoke && effectiveStatus === 'pending' && (
                              <button
                                type="button"
                                onClick={() => handleRevoke(invId)}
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
                    <td colSpan={7} className="py-8 text-center text-zinc-500 text-xs">
                      No invitations found.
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
                  <span>{inviteSubmitting ? 'Generating Link...' : 'Send Invitation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Share Invitation Link Modal */}
      {showShareModal && shareModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-2xl max-w-lg w-full p-6 shadow-2xl relative space-y-4">
            <button
              type="button"
              onClick={() => setShowShareModal(false)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 text-emerald-400">
              <CheckCircle className="w-5 h-5" />
              <h3 className="text-base font-bold text-white">Invitation Link Ready</h3>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Share this single-use invitation link securely with the invited administrator via WhatsApp, email, or direct message. For security, this raw link is not stored on the server.
            </p>

            <div className="p-3.5 rounded-xl bg-[#1A1A1A] border border-[#2A2A2A] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Invited Email:</span>
                <span className="font-mono text-white">{shareModalData.email}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Assigned Role:</span>
                <span className="font-medium text-emerald-400">{shareModalData.role}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Expires At:</span>
                <span className="font-mono text-zinc-200">
                  {shareModalData.expiresAt ? new Date(shareModalData.expiresAt).toLocaleString() : '24 hours'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
                Secure Invitation URL
              </label>
              <input
                type="text"
                readOnly
                value={shareModalData.inviteUrl || ''}
                onClick={(e) => e.target.select()}
                className="w-full bg-[#0F0F0F] border border-[#2D2D2D] rounded-lg px-3 py-2 text-xs font-mono text-emerald-300 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(shareModalData.inviteUrl, () => {
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2500);
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs transition-colors cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copied!' : 'Copy Invitation Link'}</span>
                </button>

                <a
                  href={buildWhatsAppShareUrl(shareModalData.inviteUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#25D366] border border-[#25D366]/30 font-semibold text-xs transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>WhatsApp Share</span>
                </a>
              </div>

              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="px-3.5 py-2 text-xs text-zinc-400 hover:text-white bg-[#1F1F1F] rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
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

