import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Calendar,
  Search,
  Filter,
  RefreshCw,
  AlertTriangle,
  RotateCw,
  Clock,
  CheckCircle,
  XCircle,
  Video,
  User,
  Building,
  Briefcase
} from 'lucide-react';
import { apiRequest } from '../../services/api';

export default function AdminInterviewsPage() {
  const [interviews, setInterviews] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [status, setStatus] = useState('');
  const [interviewType, setInterviewType] = useState('');
  const [search, setSearch] = useState('');

  const activeControllerRef = useRef(null);

  const fetchInterviews = useCallback(async (page = 1) => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeControllerRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '20');
      if (status) params.set('status', status);
      if (interviewType) params.set('interviewType', interviewType);
      if (search) params.set('search', search);

      const res = await apiRequest(`/api/admin/interviews?${params.toString()}`, {
        signal: controller.signal
      });

      setInterviews(res.interviews || []);
      if (res.pagination) {
        setPagination(res.pagination);
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Failed to load interview sessions.');
      }
    } finally {
      setLoading(false);
    }
  }, [status, interviewType, search]);

  useEffect(() => {
    fetchInterviews(1);
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
  }, [fetchInterviews]);

  const statusBadges = {
    Confirmed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    Pending: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    Completed: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    Cancelled: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
    Rescheduled: 'bg-purple-500/10 text-purple-400 border-purple-500/30'
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#262626] pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <Calendar className="w-5 h-5 text-emerald-400" />
            <h1 className="text-xl font-bold text-white tracking-wide">Interview Oversight</h1>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Read-only surveillance of candidate technical interviews, calendar slots, and completion states.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchInterviews(pagination.page)}
          disabled={loading}
          className="p-2 text-zinc-400 hover:text-white bg-[#161616] border border-[#262626] rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
          title="Refresh interviews"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#111111] p-4 rounded-xl border border-[#262626]">
        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            placeholder="Search candidate, job title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>

        {/* Status Filter */}
        <div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="">All Statuses</option>
            <option value="Confirmed">Confirmed</option>
            <option value="Pending">Pending</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
            <option value="Rescheduled">Rescheduled</option>
          </select>
        </div>

        {/* Interview Type */}
        <div>
          <select
            value={interviewType}
            onChange={(e) => setInterviewType(e.target.value)}
            className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="">All Session Types</option>
            <option value="Technical Interview">Technical Interview</option>
            <option value="Behavioral Interview">Behavioral Interview</option>
            <option value="Initial Screening">Initial Screening</option>
            <option value="System Design">System Design</option>
          </select>
        </div>
      </div>

      {/* Error state with retry */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchInterviews(pagination.page)}
            className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 rounded font-medium transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !interviews.length && (
        <div className="py-16 text-center space-y-3">
          <RotateCw className="w-6 h-6 animate-spin mx-auto text-emerald-400" />
          <p className="text-xs text-zinc-400">Loading interview schedule...</p>
        </div>
      )}

      {/* Interviews Table */}
      <div className="bg-[#111111] border border-[#262626] rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#161616] text-zinc-400 border-b border-[#262626] uppercase font-mono text-[10px]">
              <tr>
                <th className="py-3 px-4">Candidate &amp; Job</th>
                <th className="py-3 px-4">Session Type</th>
                <th className="py-3 px-4">Scheduled Date</th>
                <th className="py-3 px-4">Time Zone</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262626] text-zinc-300">
              {interviews.map((i) => {
                const badge = statusBadges[i.status] || 'bg-zinc-800 text-zinc-300 border-zinc-700';

                return (
                  <tr key={i._id || i.id} className="hover:bg-[#151515] transition-colors">
                    <td className="py-3.5 px-4 font-medium text-white">
                      <div className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-zinc-500" />
                        <span>{i.candidateName || 'Candidate'}</span>
                      </div>
                      <div className="text-[11px] text-zinc-500 flex items-center gap-1 mt-0.5 font-normal">
                        <Briefcase className="w-3 h-3 text-zinc-600" />
                        <span>{i.jobTitle || 'Engineering Role'}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-zinc-300 font-mono text-[11px]">
                      {i.interviewType || 'Technical Interview'}
                    </td>

                    <td className="py-3.5 px-4 text-zinc-300 font-mono text-[11px]">
                      {i.proposedDate ? new Date(i.proposedDate).toLocaleString() : 'TBD'}
                    </td>

                    <td className="py-3.5 px-4 text-zinc-400 font-mono text-[11px]">
                      {i.timeZone || 'EST'}
                    </td>

                    <td className="py-3.5 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-medium border ${badge}`}>
                        {i.status || 'Pending'}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {interviews.length === 0 && !loading && (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-zinc-500 text-xs">
                    No interview sessions found matching the filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {pagination.totalPages > 1 && (
          <div className="p-4 border-t border-[#262626] bg-[#141414] flex items-center justify-between text-xs text-zinc-400">
            <div>
              Showing page <strong className="text-white">{pagination.page}</strong> of{' '}
              <strong className="text-white">{pagination.totalPages}</strong> ({pagination.total} total)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1 || loading}
                onClick={() => fetchInterviews(pagination.page - 1)}
                className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white transition-colors"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => fetchInterviews(pagination.page + 1)}
                className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

