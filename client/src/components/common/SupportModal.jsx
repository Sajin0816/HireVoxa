import React, { useState, useEffect } from 'react';
import { HelpCircle, Send, CheckCircle2, AlertCircle, RefreshCw, MessageSquare, ChevronDown, ChevronUp } from 'lucide-react';
import Modal from './Modal';
import { api } from '../../services/api';

export default function SupportModal({ isOpen, onClose }) {
  const [tab, setTab] = useState('new'); // 'new' | 'list'
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Technical');
  const [priority, setPriority] = useState('medium');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [expandedTicketId, setExpandedTicketId] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadTickets = async () => {
    try {
      setFetching(true);
      setErrorMsg('');
      const res = await api.getSupportTickets();
      if (res && res.data) {
        setTickets(res.data);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to fetch tickets');
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSuccessMsg('');
      setErrorMsg('');
      if (tab === 'list') {
        loadTickets();
      }
    }
  }, [isOpen, tab]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) {
      setErrorMsg('Please provide both a subject and a description.');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg('');
      const res = await api.createSupportTicket({
        subject: subject.trim(),
        category,
        priority,
        description: description.trim()
      });

      if (res?.success) {
        setSuccessMsg(`Support ticket ${res.ticket?.ticketNumber || ''} created successfully! Our team will review it promptly.`);
        setSubject('');
        setDescription('');
        setCategory('Technical');
        setPriority('medium');
        // Reload list in background
        loadTickets();
      } else {
        setErrorMsg(res?.message || 'Failed to submit ticket');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error submitting support ticket');
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status) => {
    const s = (status || 'open').toLowerCase();
    if (s === 'resolved' || s === 'closed') {
      return <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">{status}</span>;
    }
    if (s === 'in_progress') {
      return <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">In Progress</span>;
    }
    return <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">Open</span>;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="GitNexus Support & Help Desk"
      subtitle="Connect directly with GitNexus platform operations and engineering"
      maxWidth="max-w-2xl"
    >
      {/* Tabs */}
      <div className="flex border-b border-[#303030] mb-6">
        <button
          onClick={() => { setTab('new'); setSuccessMsg(''); setErrorMsg(''); }}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            tab === 'new'
              ? 'border-emerald-500 text-white'
              : 'border-transparent text-[#A3A3A3] hover:text-white'
          }`}
        >
          Submit New Ticket
        </button>
        <button
          onClick={() => { setTab('list'); loadTickets(); }}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            tab === 'list'
              ? 'border-emerald-500 text-white'
              : 'border-transparent text-[#A3A3A3] hover:text-white'
          }`}
        >
          My Tickets ({tickets.length})
        </button>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {tab === 'new' ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of your question or issue"
              className="w-full px-3.5 py-2.5 bg-[#202020] border border-[#383838] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#202020] border border-[#383838] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
              >
                <option value="Technical">Technical Issue</option>
                <option value="Billing">Billing & Subscription</option>
                <option value="Account">Account Access & Security</option>
                <option value="Candidate Matching">Candidate Matching / Discovery</option>
                <option value="Platform Feedback">Platform Feedback</option>
                <option value="Other">Other Inquiry</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#202020] border border-[#383838] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500"
              >
                <option value="low">Low - General query</option>
                <option value="medium">Medium - Standard inquiry</option>
                <option value="high">High - Impairing workflow</option>
                <option value="urgent">Urgent - Critical blocker</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A3A3A3] mb-1.5">Description & Details</label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide relevant details, steps to reproduce, or any questions..."
              className="w-full px-3.5 py-2.5 bg-[#202020] border border-[#383838] rounded-xl text-white text-sm focus:outline-none focus:border-emerald-500 resize-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#A3A3A3] hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Submit Ticket</span>
                </>
              )}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          {fetching ? (
            <div className="py-8 text-center text-[#A3A3A3] flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Loading tickets...</span>
            </div>
          ) : tickets.length === 0 ? (
            <div className="py-8 text-center">
              <HelpCircle className="w-10 h-10 text-[#505050] mx-auto mb-2" />
              <p className="text-sm text-[#A3A3A3]">You have not submitted any support tickets yet.</p>
              <button
                onClick={() => setTab('new')}
                className="mt-3 text-xs text-emerald-400 hover:text-emerald-300 underline"
              >
                Create your first ticket
              </button>
            </div>
          ) : (
            tickets.map((t) => (
              <div
                key={t._id || t.id}
                className="border border-[#2a2a2a] bg-[#1d1d1d] rounded-2xl p-4 transition-colors hover:border-[#383838]"
              >
                <div
                  className="flex items-start justify-between cursor-pointer"
                  onClick={() => setExpandedTicketId(expandedTicketId === (t._id || t.id) ? null : (t._id || t.id))}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-[#A3A3A3]">{t.ticketNumber}</span>
                      {getStatusBadge(t.status)}
                      <span className="text-xs text-[#707070]">• {t.category}</span>
                    </div>
                    <h4 className="text-sm font-medium text-white">{t.subject}</h4>
                    <p className="text-xs text-[#808080]">
                      Submitted {t.createdAt ? new Date(t.createdAt).toLocaleDateString() : 'recently'}
                    </p>
                  </div>
                  <div className="text-[#808080]">
                    {expandedTicketId === (t._id || t.id) ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </div>
                </div>

                {expandedTicketId === (t._id || t.id) && (
                  <div className="mt-3 pt-3 border-t border-[#2e2e2e] space-y-3 text-xs">
                    <div>
                      <span className="text-[#A3A3A3] font-medium">Description:</span>
                      <p className="mt-1 text-[#D4D4D4] whitespace-pre-wrap">{t.description}</p>
                    </div>

                    {t.responses && t.responses.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-[#2a2a2a]">
                        <span className="text-emerald-400 font-medium flex items-center gap-1">
                          <MessageSquare className="w-3.5 h-3.5" /> Staff Responses:
                        </span>
                        {t.responses.map((resp, i) => (
                          <div key={i} className="bg-[#242424] p-2.5 rounded-xl border border-[#303030]">
                            <p className="text-[#D4D4D4] whitespace-pre-wrap">{resp.message || resp.content}</p>
                            <span className="text-[10px] text-[#707070] mt-1 block">
                              {resp.authorRole || 'Support Staff'} • {resp.createdAt ? new Date(resp.createdAt).toLocaleString() : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </Modal>
  );
}
