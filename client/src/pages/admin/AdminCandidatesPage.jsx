import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Users,
  Search,
  Filter,
  RefreshCw,
  AlertTriangle,
  RotateCw,
  CheckCircle2,
  Clock,
  Eye,
  X,
  MapPin,
  Briefcase,
  GraduationCap
} from 'lucide-react';
import { apiRequest } from '../../services/api';

export default function AdminCandidatesPage() {
  const [candidates, setCandidates] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('');
  const [seniority, setSeniority] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('');

  // Selected candidate detail modal
  const [selectedCandidate, setSelectedCandidate] = useState(null);

  const activeControllerRef = useRef(null);

  const fetchCandidates = useCallback(async (page = 1) => {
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
      if (search) params.set('search', search);
      if (country) params.set('country', country);
      if (seniority) params.set('seniority', seniority);
      if (verificationStatus) params.set('verificationStatus', verificationStatus);

      const res = await apiRequest(`/api/admin/candidates?${params.toString()}`, {
        signal: controller.signal
      });

      setCandidates(res.candidates || []);
      if (res.pagination) {
        setPagination(res.pagination);
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Failed to load candidates.');
      }
    } finally {
      setLoading(false);
    }
  }, [search, country, seniority, verificationStatus]);

  useEffect(() => {
    fetchCandidates(1);
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
  }, [fetchCandidates]);

  const statusBadges = {
    Verified: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    'Under Review': 'bg-amber-500/10 text-amber-400 border-amber-500/30',
    'Pending Verification': 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#262626] pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-400" />
            <h1 className="text-xl font-bold text-white tracking-wide">Candidate Management</h1>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Global engineering talent profiles, verification statuses, and redacted credentials.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchCandidates(pagination.page)}
          disabled={loading}
          className="p-2 text-zinc-400 hover:text-white bg-[#161616] border border-[#262626] rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
          title="Refresh candidates"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-[#111111] p-4 rounded-xl border border-[#262626]">
        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            placeholder="Search name, title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>

        {/* Verification Status */}
        <div>
          <select
            value={verificationStatus}
            onChange={(e) => setVerificationStatus(e.target.value)}
            className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="">All Verification States</option>
            <option value="Verified">Verified</option>
            <option value="Under Review">Under Review</option>
            <option value="Pending Verification">Pending Verification</option>
          </select>
        </div>

        {/* Seniority */}
        <div>
          <select
            value={seniority}
            onChange={(e) => setSeniority(e.target.value)}
            className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500/50"
          >
            <option value="">All Seniorities</option>
            <option value="Senior">Senior</option>
            <option value="Lead">Lead</option>
            <option value="Mid">Mid Level</option>
            <option value="Junior">Junior</option>
          </select>
        </div>

        {/* Country */}
        <div>
          <input
            type="text"
            placeholder="Filter by country..."
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="w-full bg-[#181818] border border-[#2A2A2A] rounded-lg px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/50"
          />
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
            onClick={() => fetchCandidates(pagination.page)}
            className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 rounded font-medium transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !candidates.length && (
        <div className="py-16 text-center space-y-3">
          <RotateCw className="w-6 h-6 animate-spin mx-auto text-emerald-400" />
          <p className="text-xs text-zinc-400">Loading candidate records...</p>
        </div>
      )}

      {/* Table */}
      <div className="bg-[#111111] border border-[#262626] rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#161616] text-zinc-400 border-b border-[#262626] uppercase font-mono text-[10px]">
              <tr>
                <th className="py-3 px-4">Candidate</th>
                <th className="py-3 px-4">Role &amp; Seniority</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Verification</th>
                <th className="py-3 px-4">Skills</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262626] text-zinc-300">
              {candidates.map((c) => {
                const badge = statusBadges[c.verificationStatus] || 'bg-zinc-800 text-zinc-300 border-zinc-700';

                return (
                  <tr key={c._id || c.id} className="hover:bg-[#151515] transition-colors">
                    <td className="py-3.5 px-4 font-medium text-white">
                      <div>{c.name}</div>
                      <div className="text-[11px] text-zinc-500 truncate max-w-xs">{c.headline || c.title}</div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="text-zinc-200">{c.title || 'Software Engineer'}</div>
                      <div className="text-[10px] text-zinc-500 font-mono">{c.seniority || 'Unspecified'}</div>
                    </td>

                    <td className="py-3.5 px-4 text-zinc-400">
                      {c.country ? `${c.city ? `${c.city}, ` : ''}${c.country}` : 'LATAM'}
                    </td>

                    <td className="py-3.5 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-medium border ${badge}`}>
                        {c.verificationStatus || 'Under Review'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {(c.skills || []).slice(0, 3).map((s) => (
                          <span key={s} className="px-1.5 py-0.5 rounded bg-zinc-800/80 text-zinc-400 text-[10px] font-mono">
                            {s}
                          </span>
                        ))}
                        {(c.skills || []).length > 3 && (
                          <span className="text-[10px] text-zinc-500 font-mono self-center">
                            +{c.skills.length - 3}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedCandidate(c)}
                        className="px-2.5 py-1 text-[11px] font-medium rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {candidates.length === 0 && !loading && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-zinc-500 text-xs">
                    No candidates found matching the selected criteria.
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
                onClick={() => fetchCandidates(pagination.page - 1)}
                className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white transition-colors"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => fetchCandidates(pagination.page + 1)}
                className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-white transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Candidate Detail Modal */}
      {selectedCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-2xl max-w-2xl w-full p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setSelectedCandidate(null)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="space-y-4">
              <div className="border-b border-[#262626] pb-4">
                <h3 className="text-lg font-bold text-white">{selectedCandidate.name}</h3>
                <p className="text-xs text-zinc-400 mt-0.5">{selectedCandidate.headline || selectedCandidate.title}</p>
                <div className="flex items-center gap-3 mt-2 text-xs text-zinc-500 font-mono">
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-zinc-400" />
                    {selectedCandidate.country || 'LATAM'}
                  </span>
                  <span>|</span>
                  <span>Seniority: {selectedCandidate.seniority || 'Unspecified'}</span>
                  <span>|</span>
                  <span>Status: {selectedCandidate.verificationStatus}</span>
                </div>
              </div>

              {selectedCandidate.summary && (
                <div>
                  <h4 className="text-xs font-semibold text-zinc-300 uppercase tracking-wider mb-1">Executive Summary</h4>
                  <p className="text-xs text-zinc-400 leading-relaxed bg-[#1A1A1A] p-3 rounded-lg border border-[#262626]">
                    {selectedCandidate.summary}
                  </p>
                </div>
              )}

              {selectedCandidate.skills && selectedCandidate.skills.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-zinc-300 uppercase tracking-wider mb-2">Technical Skills</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCandidate.skills.map((s) => (
                      <span key={s} className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-xs font-mono border border-zinc-700">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="text-[11px] text-zinc-500 border-t border-[#262626] pt-3">
                * Note: In compliance with least-privilege administrative standards, private resume binary data and candidate communication streams are redacted.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

