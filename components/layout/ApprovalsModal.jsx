'use client';

import { useState, useEffect } from 'react';
import { 
  ShieldAlert, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  User, 
  DollarSign, 
  Trash2, 
  X, 
  RefreshCw, 
  Check, 
  AlertTriangle,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function ApprovalsModal({ isOpen, onClose, currentUser }) {
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('ALL'); // 'ALL', 'PENDING', 'APPROVED', 'REJECTED'
  const [processingId, setProcessingId] = useState(null);
  const [reviewNotesMap, setReviewNotesMap] = useState({});

  useEffect(() => {
    if (isOpen) {
      fetchApprovals();
    }
  }, [isOpen]);

  const fetchApprovals = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/approvals');
      const data = await res.json();
      if (data.success) {
        setApprovals(data.data || []);
      }
    } catch (err) {
      console.error('Failed to load approvals:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (id, status) => {
    setProcessingId(id);
    const reviewNotes = reviewNotesMap[id] || '';
    try {
      const res = await fetch(`/api/approvals/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reviewNotes }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || `Request ${status.toLowerCase()} successfully!`);
        fetchApprovals();
      } else {
        toast.error(data.error || 'Failed to process request');
      }
    } catch (err) {
      toast.error('Network error processing approval');
    } finally {
      setProcessingId(null);
    }
  };

  if (!isOpen) return null;

  const isOwner = ['OWNER', 'ADMIN'].includes(currentUser?.role);
  const isCoOwner = currentUser?.role === 'CO_OWNER';

  const filteredApprovals = approvals.filter((a) => {
    if (activeFilter === 'ALL') return true;
    return a.status === activeFilter;
  });

  const pendingCount = approvals.filter((a) => a.status === 'PENDING').length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-150">
      <div className="glass-modal rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200/80 dark:border-slate-800 my-auto max-h-[92vh] flex flex-col overflow-hidden text-slate-900 dark:text-white font-sans">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-amber-600 via-amber-700 to-slate-900 text-white flex items-center justify-between border-b border-amber-500/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center border border-white/20 shadow-inner">
              <ShieldAlert className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base sm:text-lg font-outfit uppercase tracking-tight">
                  {isOwner ? 'Executive Owner Approvals' : 'Co-Owner Permission Requests'}
                </h3>
                {pendingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white font-mono animate-pulse">
                    {pendingCount} PENDING
                  </span>
                )}
              </div>
              <p className="text-[11px] text-amber-200/90 font-outfit">
                {isOwner
                  ? 'Confirm or reject sensitive governance decisions submitted by Co-Owners'
                  : 'Track status of your submitted requests for staff termination and salary changes'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={fetchApprovals}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition active:scale-95"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition active:scale-95"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 p-2 bg-slate-100 dark:bg-slate-900/60 border-b border-slate-200/60 dark:border-slate-800/60 text-xs font-bold font-outfit">
          {[
            { id: 'ALL', label: 'All Requests' },
            { id: 'PENDING', label: `Pending (${pendingCount})` },
            { id: 'APPROVED', label: 'Approved' },
            { id: 'REJECTED', label: 'Rejected' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setActiveFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl transition ${
                activeFilter === f.id
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* List Content */}
        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto max-h-[60vh]">
          {loading ? (
            <div className="p-10 text-center space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-amber-500 mx-auto" />
              <p className="text-xs text-slate-500 font-semibold font-outfit">Loading requests...</p>
            </div>
          ) : filteredApprovals.length === 0 ? (
            <div className="p-12 text-center space-y-2 font-outfit">
              <ShieldCheck className="w-12 h-12 text-emerald-500/40 mx-auto" />
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">No Approval Requests</h4>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                {activeFilter === 'PENDING'
                  ? 'All decisions are confirmed! No pending items requiring Owner action.'
                  : 'No requests found matching the selected filter.'}
              </p>
            </div>
          ) : (
            filteredApprovals.map((req) => {
              const payload = typeof req.payload === 'string' ? JSON.parse(req.payload) : req.payload;
              const isPending = req.status === 'PENDING';
              const isApproved = req.status === 'APPROVED';
              const isRejected = req.status === 'REJECTED';

              return (
                <div
                  key={req.id}
                  className={`p-4 rounded-2xl border transition-all space-y-3 font-outfit ${
                    isPending
                      ? 'bg-amber-500/5 border-amber-500/30 dark:bg-amber-500/10'
                      : isApproved
                      ? 'bg-emerald-500/5 border-emerald-500/20'
                      : 'bg-rose-500/5 border-rose-500/20'
                  }`}
                >
                  {/* Top Bar: Title & Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase font-mono ${
                          req.actionType === 'EMPLOYEE_DELETE'
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                            : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20'
                        }`}>
                          {req.actionType === 'EMPLOYEE_DELETE' ? '🛑 STAFF REMOVAL' : '💰 SALARY ADJUSTMENT'}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {new Date(req.createdAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                        {req.title}
                      </h4>
                      {req.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {req.description}
                        </p>
                      )}
                    </div>

                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase font-mono flex items-center gap-1 shrink-0 ${
                      isPending
                        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40'
                        : isApproved
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                        : 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40'
                    }`}>
                      {isPending ? <Clock className="w-3 h-3" /> : isApproved ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {req.status}
                    </span>
                  </div>

                  {/* Requester & Payload Info */}
                  <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200/50 dark:border-slate-800/50 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                      <User className="w-3.5 h-3.5 text-amber-500" />
                      <span>Requested by: <strong className="text-slate-900 dark:text-white">{req.requesterName || req.requestedBy}</strong></span>
                    </div>

                    {payload?.oldSalary !== undefined && payload?.newSalary !== undefined && (
                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                        <span className="text-slate-400">₹{payload.oldSalary}</span>
                        <ArrowRight className="w-3 h-3 text-emerald-500" />
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400">₹{payload.newSalary}</span>
                        <span className="text-[10px] text-slate-500 font-sans">({payload.salaryType})</span>
                      </div>
                    )}
                  </div>

                  {/* Review Info (if already processed) */}
                  {!isPending && req.reviewedBy && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between border-t border-slate-200/40 dark:border-slate-800/40 pt-2">
                      <span>Reviewed by: <strong className="text-slate-900 dark:text-white">{req.reviewedBy}</strong></span>
                      {req.reviewNotes && <span className="italic">Note: &ldquo;{req.reviewNotes}&rdquo;</span>}
                    </div>
                  )}

                  {/* Owner Action Buttons (for PENDING only) */}
                  {isPending && isOwner && (
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                      <input
                        type="text"
                        placeholder="Optional remarks / note..."
                        value={reviewNotesMap[req.id] || ''}
                        onChange={(e) => setReviewNotesMap({ ...reviewNotesMap, [req.id]: e.target.value })}
                        className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs flex-1"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          disabled={processingId === req.id}
                          onClick={() => handleAction(req.id, 'REJECTED')}
                          className="px-3.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-bold transition active:scale-95 disabled:opacity-50"
                        >
                          Reject
                        </button>
                        <button
                          disabled={processingId === req.id}
                          onClick={() => handleAction(req.id, 'APPROVED')}
                          className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md text-xs font-black transition active:scale-95 disabled:opacity-50 flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve &amp; Execute
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-100 dark:bg-slate-900/80 border-t border-slate-200/80 dark:border-slate-800 flex justify-between items-center text-xs font-outfit">
          <span className="text-[11px] text-slate-500">
            {isOwner ? '👑 Root Owner Governance Control' : '🤝 Co-Owner Two-Tier Authorization Mode'}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold transition hover:bg-slate-300"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
