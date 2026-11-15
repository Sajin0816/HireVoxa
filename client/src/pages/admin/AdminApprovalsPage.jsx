import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/api';
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  RefreshCw,
  AlertTriangle,
  UserCheck,
  FileText,
  ChevronRight,
  Shield,
  Check,
  X
} from 'lucide-react';

export default function AdminApprovalsPage() {
  const { user } = useAuth();
  const isSuperAdmin = (user?.adminRole || '').toLowerCase() === 'super_admin' || (user?.adminRole || '').toLowerCase() === 'owner';

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Decision Modal State
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [decisionError, setDecisionError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const fetchApprovalRequests = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const res = await apiRequest(`/admin/approval-requests${qs}`);
      setRequests(res.approvalRequests || []);
    } catch (err) {
      console.error('Failed to fetch approval requests:', err);
      setError(err.message || 'Failed to load approval requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApprovalRequests();
  }, [statusFilter]);

  const handleOpenDecisionModal = (req) => {
    setSelectedRequest(req);
    setDecisionNotes('');
    setDecisionError(null);
  };

  const handleCloseDecisionModal = () => {
    setSelectedRequest(null);
    setDecisionNotes('');
    setDecisionError(null);
  };

  const handleDecision = async (decision) => {
    if (!selectedRequest) return;
    setIsSubmitting(true);
    setDecisionError(null);
    try {
      await apiRequest(`/admin/approval-requests/${selectedRequest._id || selectedRequest.id}/decide`, {
        method: 'PATCH',
        body: JSON.stringify({
          decision,
          notes: decisionNotes
        })
      });
      setSuccessMessage(`Approval request successfully ${decision}.`);
      setTimeout(() => setSuccessMessage(null), 4000);
      handleCloseDecisionModal();
      await fetchApprovalRequests();
    } catch (err) {
      console.error(`Failed to ${decision} request:`, err);
      setDecisionError(err.message || `Failed to record ${decision} decision.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredRequests = requests.filter((r) => {
    const q = searchQuery.toLowerCase();
    const actionMatch = (r.action || '').toLowerCase().includes(q);
    const emailMatch = (r.requesterEmail || '').toLowerCase().includes(q);
    const nameMatch = (r.requesterName || '').toLowerCase().includes(q);
    const targetMatch = (r.targetType || '').toLowerCase().includes(q);
    return actionMatch || emailMatch || nameMatch || targetMatch;
  });

  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const approvedCount = requests.filter((r) => r.status === 'approved').length;
  const rejectedCount = requests.filter((r) => r.status === 'rejected').length;

  const roleColors = {
    super_admin: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
    operations_admin: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30',
    recruiter: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
    support_admin: 'text-blue-400 bg-blue-500/10 border-blue-500/30',
    analyst: 'text-purple-400 bg-purple-500/10 border-purple-500/30'
  };

  const statusBadges = {
    pending: { label: 'Pending Owner Review', color: 'text-amber-400 bg-amber-500/10 border-amber-500/30', icon: Clock },
    approved: { label: 'Approved by Super Admin', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30', icon: CheckCircle2 },
    rejected: { label: 'Rejected by Super Admin', color: 'text-rose-400 bg-rose-500/10 border-rose-500/30', icon: XCircle },
    executed: { label: 'One-Time Executed', color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30', icon: UserCheck }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-white tracking-wide">Super Admin Approval Center</h1>
            <span className="text-[10px] font-mono uppercase bg-amber-500/10 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded">
              Governance Control
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Authorize or deny privileged operational requests outside standard RBAC permissions.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchApprovalRequests}
          disabled={loading}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#161616] border border-[#262626] text-zinc-300 hover:text-white hover:border-zinc-700 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {successMessage && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-400 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-[#141414] border border-[#262626] rounded-xl flex items-center justify-between">
          <div>
            <div className="text-[11px] text-zinc-500 uppercase tracking-wider font-mono">Pending Review</div>
            <div className="text-2xl font-bold text-amber-400 mt-1">{pendingCount}</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-[#141414] border border-[#262626] rounded-xl flex items-center justify-between">
          <div>
            <div className="text-[11px] text-zinc-500 uppercase tracking-wider font-mono">Approved Requests</div>
            <div className="text-2xl font-bold text-emerald-400 mt-1">{approvedCount}</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-[#141414] border border-[#262626] rounded-xl flex items-center justify-between">
          <div>
            <div className="text-[11px] text-zinc-500 uppercase tracking-wider font-mono">Rejected / Denied</div>
            <div className="text-2xl font-bold text-rose-400 mt-1">{rejectedCount}</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
            <XCircle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-[#141414] border border-[#262626] rounded-xl">
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          {['all', 'pending', 'approved', 'rejected'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition ${
                statusFilter === status
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                  : 'text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-zinc-500" />
          <input
            type="text"
            placeholder="Search action or employee..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-[#0e0e0e] border border-[#262626] rounded-lg text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
          />
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-[#141414] border border-[#262626] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-zinc-500 text-xs flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
            Loading approval requests...
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="p-8 text-center text-zinc-500 text-xs">
            No approval requests found matching current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-[#181818] border-b border-[#262626] text-zinc-400 text-[11px] uppercase tracking-wider font-mono">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Requester</th>
                  <th className="px-4 py-3">Requested Action</th>
                  <th className="px-4 py-3">Target Resource</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626]/50">
                {filteredRequests.map((req) => {
                  const badge = statusBadges[req.status] || statusBadges.pending;
                  const Icon = badge.icon;
                  const roleColor = roleColors[req.requesterRole] || 'text-zinc-400 bg-zinc-800 border-zinc-700';

                  return (
                    <tr key={req._id || req.id} className="hover:bg-[#181818] transition">
                      <td className="px-4 py-3 whitespace-nowrap text-zinc-400 font-mono text-[11px]">
                        {new Date(req.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium text-white">{req.requesterName}</div>
                        <div className="text-[11px] text-zinc-500 flex items-center gap-1.5 mt-0.5">
                          <span>{req.requesterEmail}</span>
                          <span className={`px-1.5 py-0.2 rounded border text-[9px] uppercase font-mono ${roleColor}`}>
                            {req.requesterRole}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-white">{req.action}</div>
                        <div className="text-[11px] text-zinc-400 truncate max-w-xs">{req.reason}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] font-mono border border-zinc-700">
                          {req.targetType} {req.targetId ? `#${req.targetId.slice(-6)}` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${badge.color}`}>
                          <Icon className="w-3 h-3" />
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenDecisionModal(req)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[#1e1e1e] border border-[#333] text-zinc-200 hover:text-white hover:border-zinc-500 transition"
                        >
                          {req.status === 'pending' && isSuperAdmin ? 'Review & Decide' : 'View Details'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review & Decision Modal */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#141414] border border-[#262626] rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#262626] pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white">Privileged Action Review</h3>
              </div>
              <button
                type="button"
                onClick={handleCloseDecisionModal}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {decisionError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-400 text-xs">
                {decisionError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 bg-[#181818] rounded-lg border border-[#262626]">
                <div>
                  <span className="text-zinc-500 block text-[10px] uppercase font-mono">Requester:</span>
                  <span className="text-white font-medium">{selectedRequest.requesterName}</span>
                  <span className="text-zinc-400 block text-[11px]">{selectedRequest.requesterEmail}</span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px] uppercase font-mono">Assigned Role:</span>
                  <span className="text-cyan-400 font-medium">{selectedRequest.requesterRole}</span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px] uppercase font-mono">Action Requested:</span>
                  <span className="text-amber-400 font-mono font-medium">{selectedRequest.action}</span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[10px] uppercase font-mono">Target:</span>
                  <span className="text-zinc-300 font-mono">{selectedRequest.targetType} {selectedRequest.targetId}</span>
                </div>
              </div>

              <div>
                <span className="text-zinc-400 font-medium block mb-1">Employee Justification / Reason:</span>
                <p className="p-3 bg-[#111111] border border-[#262626] rounded-lg text-zinc-300 text-xs">
                  {selectedRequest.reason}
                </p>
              </div>

              {selectedRequest.payload && Object.keys(selectedRequest.payload).length > 0 && (
                <div>
                  <span className="text-zinc-400 font-medium block mb-1">Payload Context:</span>
                  <pre className="p-2.5 bg-[#0b0b0b] border border-[#262626] rounded-lg text-[11px] font-mono text-zinc-400 overflow-x-auto max-h-32">
                    {JSON.stringify(selectedRequest.payload, null, 2)}
                  </pre>
                </div>
              )}

              {selectedRequest.status !== 'pending' && (
                <div className="p-3 bg-[#161616] border border-[#262626] rounded-lg space-y-1">
                  <div className="text-[11px] text-zinc-400">
                    Decision: <strong className="text-white uppercase">{selectedRequest.status}</strong> by{' '}
                    <span className="text-amber-400">{selectedRequest.deciderEmail || 'Super Admin'}</span>
                  </div>
                  {selectedRequest.decisionNotes && (
                    <div className="text-[11px] text-zinc-500">Notes: {selectedRequest.decisionNotes}</div>
                  )}
                </div>
              )}

              {selectedRequest.status === 'pending' && isSuperAdmin && (
                <div>
                  <label htmlFor="decisionNotes" className="text-zinc-300 block mb-1 font-medium">
                    Super Admin Decision Notes:
                  </label>
                  <textarea
                    id="decisionNotes"
                    rows="2"
                    value={decisionNotes}
                    onChange={(e) => setDecisionNotes(e.target.value)}
                    placeholder="Enter reason or instructions for this decision..."
                    className="w-full p-2.5 bg-[#111] border border-[#262626] rounded-lg text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#262626]">
              <button
                type="button"
                onClick={handleCloseDecisionModal}
                disabled={isSubmitting}
                className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white"
              >
                Close
              </button>

              {selectedRequest.status === 'pending' && isSuperAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => handleDecision('rejected')}
                    disabled={isSubmitting}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 rounded-lg text-xs font-medium transition"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject Request
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision('approved')}
                    disabled={isSubmitting}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 text-black hover:bg-emerald-400 rounded-lg text-xs font-medium transition"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve Privilege
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
