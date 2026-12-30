'use client';
import { confirmAction } from '@/lib/confirmAction';

import { useState, useEffect } from 'react';
import { X, CheckCircle2, CreditCard, Calendar, DollarSign, FileText, Hash } from 'lucide-react';
import toast from 'react-hot-toast';
import { formatCurrency } from '@/lib/utils';

/**
 * Modal for settling an UNPAID or PARTIAL crop purchase voucher and marking it PARTIAL or PAID.
 */
export default function PurchasePayModal({ isOpen, onClose, purchase, farmerName = '', onSuccess }) {
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const dueAmount = parseFloat(purchase?.dueAmount || 0);
  const netAmount = parseFloat(purchase?.netAmount || 0);
  const paidAmount = parseFloat(purchase?.paidAmount || 0);

  useEffect(() => {
    if (isOpen && purchase) {
      setAmount(dueAmount > 0 ? dueAmount.toFixed(2) : '');
      setPaymentMode('CASH');
      setDate(new Date().toISOString().split('T')[0]);
      setReferenceNo('');
      setNotes('');
      fetch('/api/accounting/accounts')
        .then((res) => res.json())
        .then((json) => {
          if (json.success) {
            setAccounts(json.data || []);
            setAccountId((prev) => prev || json.data?.find((account) => account.accountType === 'CASH')?.id || json.data?.[0]?.id || '');
          }
        })
        .catch(() => {});
    }
  }, [isOpen, purchase, dueAmount]);

  if (!isOpen || !purchase) return null;

  const payNum = parseFloat(amount) || 0;
  const willMarkFullPaid = payNum > 0 && payNum >= dueAmount - 0.01;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (payNum <= 0) {
      toast.error('Please enter a valid payment amount');
      return;
    }
    if (payNum > dueAmount + 0.01) {
      toast.error(`Amount cannot exceed remaining due (${formatCurrency(dueAmount)})`);
      return;
    }

    if (!(await confirmAction({ title: 'Record purchase payment?', description: 'Pay ₹' + payNum + ' against this purchase and update its outstanding balance.', confirmLabel: 'Record payment' }))) return;

    setSubmitting(true);
    try {
      const res = await fetch(`/api/purchases/${purchase.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: payNum,
          paymentMode,
          accountId,
          date,
          referenceNo: referenceNo || null,
          notes: notes || null,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to record payment');
      }

      toast.success(json.message || 'Payment recorded successfully!');
      if (onSuccess) onSuccess(json.data);
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="glass-modal rounded-3xl max-w-md w-full shadow-2xl overflow-hidden my-8 border border-slate-200/80 dark:border-slate-800 animate-in fade-in zoom-in duration-200 text-slate-900 dark:text-white">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-800 via-emerald-900 to-slate-900 text-white p-4 sm:p-5 flex items-center justify-between border-b border-emerald-700/40">
          <div>
            <h3 className="font-semibold text-base sm:text-lg flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-amber-400" /> Settle Purchase Payment
            </h3>
            <p className="text-xs text-emerald-200/80 font-normal mt-0.5">
              Voucher: <span className="font-mono font-semibold text-white">{purchase.purchaseNo}</span>
              {(purchase.party?.name || farmerName) ? ` • ${purchase.party?.name || farmerName}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all hover:scale-105"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-3 gap-2 p-4 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200/60 dark:border-slate-800/60 text-xs">
          <div>
            <span className="text-[10px] uppercase text-slate-500 block">Bill Total</span>
            <span className="font-bold font-mono text-slate-900 dark:text-white">{formatCurrency(netAmount)}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-500 block">Already Paid</span>
            <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(paidAmount)}</span>
          </div>
          <div className="text-right">
            <span className="text-[10px] uppercase text-amber-600 dark:text-amber-400 block">Due Balance</span>
            <span className="font-extrabold font-mono text-rose-600 dark:text-rose-400">{formatCurrency(dueAmount)}</span>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="app-label">
                <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Payment Date *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="app-input"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="app-label">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Pay Amount (₹) *
                </label>
                <button
                  type="button"
                  onClick={() => setAmount(dueAmount.toFixed(2))}
                  className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline mb-1"
                >
                  Full Due
                </button>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-2.5 font-semibold text-slate-400">₹</span>
                <input
                  type="number"
                  required
                  min="0.01"
                  max={dueAmount}
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="app-input pl-8 font-bold text-emerald-600 dark:text-emerald-400 font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="app-label"><CreditCard className="w-3.5 h-3.5 text-emerald-600" /> Paying Account *</label>
            <select required value={accountId} onChange={(e) => setAccountId(e.target.value)} className="app-select">
              <option value="">Choose cash or bank account</option>
              {accounts.map((account) => <option key={account.id} value={account.id}>{account.name} ({account.accountType})</option>)}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="app-label">
                <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Payment Mode *
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="app-select"
              >
                <option value="CASH">CASH</option>
                <option value="BANK_TRANSFER">BANK TRANSFER</option>
                <option value="UPI">UPI / PhonePe / GPay</option>
                <option value="CHEQUE">CHEQUE</option>
              </select>
            </div>

            <div>
              <label className="app-label">
                <Hash className="w-3.5 h-3.5 text-slate-400" /> Reference / UTR No
              </label>
              <input
                type="text"
                placeholder="Optional UTR / Cheque No"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="app-input"
              />
            </div>
          </div>

          <div>
            <label className="app-label">
              <FileText className="w-3.5 h-3.5 text-slate-400" /> Remarks / Notes
            </label>
            <input
              type="text"
              placeholder={`Payment for ${purchase.purchaseNo}`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="app-input"
            />
          </div>

          {/* Footer */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-bold text-xs shadow-md transition flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 text-amber-300" />
              {submitting
                ? 'Processing...'
                : willMarkFullPaid
                ? 'Confirm & Mark PAID'
                : 'Record Partial Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
