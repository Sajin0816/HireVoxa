import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Mail,
  Send,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Shield,
  RefreshCw,
  RotateCw,
  Clock,
  Ban,
  Activity
} from 'lucide-react';
import { apiRequest } from '../../services/api';

export default function AdminEmailMonitoringPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const activeControllerRef = useRef(null);

  const fetchEmailMonitoring = useCallback(async () => {
    if (activeControllerRef.current) {
      activeControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeControllerRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const res = await apiRequest('/api/admin/email-monitoring', {
        signal: controller.signal
      });
      setData(res.monitoring || null);
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Failed to load email delivery monitoring data.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEmailMonitoring();
    return () => {
      if (activeControllerRef.current) {
        activeControllerRef.current.abort();
      }
    };
  }, [fetchEmailMonitoring]);

  const deliveryStates = data?.deliveryStates || {
    generated: 0,
    accepted: 0,
    delivered: 0,
    blocked: 0,
    failed: 0
  };

  const isConfigured = Boolean(data?.providerConfigured);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#262626] pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <Mail className="w-5 h-5 text-emerald-400" />
            <h1 className="text-xl font-bold text-white tracking-wide">Email &amp; Notification Monitoring</h1>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Real-time delivery verification across transactional lifecycle emails, invitations, and alerts.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchEmailMonitoring}
          disabled={loading}
          className="p-2 text-zinc-400 hover:text-white bg-[#161616] border border-[#262626] rounded-lg transition-colors cursor-pointer self-start sm:self-auto"
          title="Refresh email status"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Honest Provider Status Alert */}
      {!isConfigured ? (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-white">Email Provider Unconfigured — Delivery Blocked</div>
            <p className="text-zinc-400 leading-relaxed">
              No transactional email provider (Resend API key) is configured in this environment. All outgoing
              invitations, application notifications, and system alerts are safely intercepted with status{' '}
              <strong className="text-amber-400 font-mono">blocked</strong>. Real delivery to external inboxes will
              remain halted until verified provider credentials are configured.
            </p>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-start gap-3">
          <CheckCircle className="w-5 h-5 shrink-0 text-emerald-400 mt-0.5" />
          <div>
            <div className="font-semibold text-white">Transactional Provider Connected (Resend)</div>
            <p className="text-zinc-400 mt-0.5">
              Live transactional email dispatch is configured via Resend REST API with exponential backoff and
              isolated error boundaries.
            </p>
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
            onClick={fetchEmailMonitoring}
            className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 rounded font-medium transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="py-16 text-center space-y-3">
          <RotateCw className="w-6 h-6 animate-spin mx-auto text-emerald-400" />
          <p className="text-xs text-zinc-400">Loading delivery telemetry...</p>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-[#111111] p-4 rounded-xl border border-[#262626] space-y-1">
          <div className="text-[11px] text-zinc-400 uppercase font-mono tracking-wider">Generated</div>
          <div className="text-2xl font-bold text-white">{deliveryStates.generated}</div>
          <div className="text-[10px] text-zinc-500">Total lifecycle triggers</div>
        </div>

        <div className="bg-[#111111] p-4 rounded-xl border border-[#262626] space-y-1">
          <div className="text-[11px] text-cyan-400 uppercase font-mono tracking-wider">Accepted</div>
          <div className="text-2xl font-bold text-cyan-400">{deliveryStates.accepted}</div>
          <div className="text-[10px] text-zinc-500">Provider accepted</div>
        </div>

        <div className="bg-[#111111] p-4 rounded-xl border border-[#262626] space-y-1">
          <div className="text-[11px] text-emerald-400 uppercase font-mono tracking-wider">Delivered</div>
          <div className="text-2xl font-bold text-emerald-400">{deliveryStates.delivered}</div>
          <div className="text-[10px] text-zinc-500">Webhook verified</div>
        </div>

        <div className="bg-[#111111] p-4 rounded-xl border border-[#262626] space-y-1">
          <div className="text-[11px] text-amber-400 uppercase font-mono tracking-wider">Blocked</div>
          <div className="text-2xl font-bold text-amber-400">{deliveryStates.blocked}</div>
          <div className="text-[10px] text-zinc-500">Provider unconfigured</div>
        </div>

        <div className="bg-[#111111] p-4 rounded-xl border border-[#262626] space-y-1">
          <div className="text-[11px] text-rose-400 uppercase font-mono tracking-wider">Failed</div>
          <div className="text-2xl font-bold text-rose-400">{deliveryStates.failed}</div>
          <div className="text-[10px] text-zinc-500">Dispatch errors</div>
        </div>
      </div>

      {/* Recent Activity Table */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-zinc-400" />
          <h2 className="text-sm font-semibold text-white">Recent Dispatch &amp; Delivery Telemetry</h2>
        </div>

        <div className="bg-[#111111] border border-[#262626] rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#161616] text-zinc-400 border-b border-[#262626] uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-4">Event Type</th>
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Honest State</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626] text-zinc-300">
                {(data?.recentEvents || []).map((e) => {
                  const isBlocked = e.status === 'blocked';
                  const badgeClass = isBlocked
                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';

                  return (
                    <tr key={e.id} className="hover:bg-[#151515] transition-colors">
                      <td className="py-3.5 px-4 font-mono text-zinc-200">{e.action}</td>
                      <td className="py-3.5 px-4 font-mono text-zinc-400">{e.recipient}</td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-medium border ${badgeClass}`}>
                          {e.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-zinc-500 text-[11px]">
                        {e.timestamp ? new Date(e.timestamp).toLocaleString() : 'Recent'}
                      </td>
                    </tr>
                  );
                })}

                {(!data?.recentEvents || data.recentEvents.length === 0) && !loading && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-zinc-500 text-xs">
                      No recent transactional email events recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

