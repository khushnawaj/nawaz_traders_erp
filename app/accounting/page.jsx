'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BookOpen,
  Calendar,
  Edit2,
  Download,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';

const today = () => new Date().toISOString().slice(0, 10);
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
};
const monthStart = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

const money = (value) =>
  `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const blankEntry = (direction = 'OUT') => ({
  date: today(),
  direction,
  accountId: '',
  destinationAccountId: '',
  amount: '',
  personName: '',
  partyId: '',
  category: '',
  paymentMode: 'CASH',
  checkNumber: '',
  checkOwner: '',
  referenceNo: '',
  notes: '',
});

export default function AccountingPage() {
  const [accounts, setAccounts] = useState([]);
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState({ openingBalance: 0, totalIn: 0, totalOut: 0, closingBalance: 0 });
  const [parties, setParties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [filterAccount, setFilterAccount] = useState('ALL');
  const [datePreset, setDatePreset] = useState('TODAY'); // TODAY, YESTERDAY, MONTH, ALL, CUSTOM
  const [fromDate, setFromDate] = useState(today());
  const [toDate, setToDate] = useState(today());
  const [typeFilter, setTypeFilter] = useState('ALL'); // ALL, IN, OUT, CHEQUE
  const [searchText, setSearchText] = useState('');

  // Modals & Editing State
  const [showEntry, setShowEntry] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingTransferPair, setEditingTransferPair] = useState(false);
  const [clearingEntry, setClearingEntry] = useState(null);
  const [clearAccountId, setClearAccountId] = useState('');
  const [showAccount, setShowAccount] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => blankEntry('OUT'));
  const [accountForm, setAccountForm] = useState({ name: '', accountType: 'CASH', openingBalance: '0' });

  const applyDatePreset = (preset) => {
    setDatePreset(preset);
    if (preset === 'TODAY') {
      const t = today();
      setFromDate(t);
      setToDate(t);
    } else if (preset === 'YESTERDAY') {
      const y = yesterday();
      setFromDate(y);
      setToDate(y);
    } else if (preset === 'MONTH') {
      setFromDate(monthStart());
      setToDate(today());
    } else if (preset === 'ALL') {
      setFromDate('');
      setToDate('');
    }
  };

  const load = useCallback(async () => {
    setError('');
    try {
      const params = new URLSearchParams();
      if (filterAccount !== 'ALL') params.set('accountId', filterAccount);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);

      const [accountRes, entryRes, partyRes] = await Promise.all([
        fetch('/api/accounting/accounts'),
        fetch(`/api/accounting/transactions?${params.toString()}`),
        fetch('/api/parties?role=ALL'),
      ]);

      const [accountJson, entryJson, partyJson] = await Promise.all([
        accountRes.json(),
        entryRes.json(),
        partyRes.json(),
      ]);

      if (!accountJson.success) throw new Error(accountJson.error || 'Could not load accounts');
      if (!entryJson.success) throw new Error(entryJson.error || 'Could not load transactions');

      setAccounts(accountJson.data);
      setEntries(entryJson.data);
      if (entryJson.summary) setSummary(entryJson.summary);
      setParties(partyJson.success ? partyJson.data : []);
      setForm((current) => ({
        ...current,
        accountId: current.accountId || accountJson.data[0]?.id || '',
        destinationAccountId: current.destinationAccountId || accountJson.data[1]?.id || '',
      }));
    } catch (err) {
      setError(err.message || 'Could not load accounting data');
    } finally {
      setLoading(false);
    }
  }, [filterAccount, fromDate, toDate]);

  useEffect(() => {
    load();
  }, [load]);

  const totalBalance = useMemo(
    () => accounts.reduce((sum, account) => sum + Number(account.balance || 0), 0),
    [accounts]
  );

  const visibleEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (typeFilter === 'IN' && entry.direction !== 'IN') return false;
      if (typeFilter === 'OUT' && entry.direction !== 'OUT') return false;
      if (typeFilter === 'CHEQUE' && entry.paymentMode !== 'CHEQUE') return false;

      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const fields = [
          entry.personName,
          entry.party?.name,
          entry.category,
          entry.notes,
          entry.checkNumber,
          entry.checkOwner,
          entry.referenceNo,
          entry.account?.name,
        ];
        return fields.some((val) => val && String(val).toLowerCase().includes(q));
      }
      return true;
    });
  }, [entries, typeFilter, searchText]);

  const openNewEntry = (direction = 'OUT') => {
    setEditingId(null);
    setEditingTransferPair(false);
    setForm({
      ...blankEntry(direction),
      accountId: filterAccount !== 'ALL' ? filterAccount : accounts[0]?.id || '',
      destinationAccountId: accounts[1]?.id || '',
    });
    setShowEntry(true);
  };

  const openEditEntry = (entry) => {
    setEditingId(entry.id);
    const isTransfer = Boolean(entry.transferGroupId);
    setEditingTransferPair(isTransfer);

    let accountId = entry.accountId;
    let destinationAccountId = '';
    if (isTransfer) {
      const sibling = entries.find(
        (e) => e.transferGroupId === entry.transferGroupId && e.id !== entry.id
      );
      if (entry.direction === 'OUT') {
        accountId = entry.accountId;
        destinationAccountId = sibling?.accountId || accounts.find((a) => a.id !== entry.accountId)?.id || '';
      } else {
        accountId = sibling?.accountId || accounts.find((a) => a.id !== entry.accountId)?.id || '';
        destinationAccountId = entry.accountId;
      }
    }

    setForm({
      date: new Date(entry.date).toISOString().slice(0, 10),
      direction: isTransfer ? 'TRANSFER' : entry.direction,
      accountId,
      destinationAccountId,
      amount: String(Number(entry.amount || 0)),
      personName: entry.personName || '',
      partyId: entry.partyId || '',
      category: entry.category === 'GENERAL' ? '' : entry.category || '',
      paymentMode: entry.paymentMode || 'CASH',
      checkNumber: entry.checkNumber || '',
      checkOwner: entry.checkOwner || '',
      referenceNo: entry.referenceNo || '',
      notes: entry.notes || '',
    });
    setShowEntry(true);
  };

  const handleDeleteEntry = async (entry) => {
    const label = entry.personName || entry.party?.name || entry.category || 'this transaction';
    const msg = entry.transferGroupId
      ? `Cancel this account transfer of ${money(entry.amount)}? Both sides of the transfer will be reversed.`
      : `Cancel ${entry.direction === 'IN' ? 'Money IN' : 'Money OUT'} entry (${label} — ${money(entry.amount)})?`;
    if (!confirm(msg)) return;

    try {
      const res = await fetch(`/api/accounting/transactions/${entry.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Could not cancel transaction');
      toast.success('Transaction cancelled and balances updated');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const clearCheque = async (event) => {
    event.preventDefault();
    if (!clearingEntry || !clearAccountId) return toast.error('Choose a cash or bank account.');
    try {
      const response = await fetch(`/api/accounting/transactions/${clearingEntry.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: clearAccountId }),
      });
      const json = await response.json();
      if (!json.success) throw new Error(json.error || 'Could not update cheque');
      toast.success(json.data.chequeStatus === 'CASHED' ? 'Cheque cashed into cash account' : 'Cheque deposited into bank account');
      setClearingEntry(null);
      setClearAccountId('');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const exportCsv = async () => {
    try {
      const params = new URLSearchParams({ all: 'true' });
      if (filterAccount !== 'ALL') params.set('accountId', filterAccount);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      const response = await fetch(`/api/accounting/transactions?${params.toString()}`);
      const json = await response.json();
      if (!json.success) throw new Error(json.error || 'Could not export ledger');
      const rows = json.data.filter((entry) => {
        if (typeFilter === 'IN' && entry.direction !== 'IN') return false;
        if (typeFilter === 'OUT' && entry.direction !== 'OUT') return false;
        if (typeFilter === 'CHEQUE' && entry.paymentMode !== 'CHEQUE') return false;
        if (!searchText.trim()) return true;
        const q = searchText.trim().toLowerCase();
        return [entry.personName, entry.party?.name, entry.category, entry.notes, entry.checkNumber, entry.checkOwner, entry.referenceNo, entry.account?.name]
          .some((value) => value && String(value).toLowerCase().includes(q));
      });
      const columns = ['Date', 'Direction', 'Amount', 'Account', 'Person / Party', 'Category', 'Payment method', 'Cheque number', 'Cheque owner', 'Cheque status', 'Reference', 'Notes', 'Running balance'];
      const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
      const csv = [columns, ...rows.map((entry) => [new Date(entry.date).toISOString().slice(0, 10), entry.direction, entry.amount, entry.account?.name, entry.personName || entry.party?.name, entry.category, entry.paymentMode, entry.checkNumber, entry.checkOwner, entry.chequeStatus, entry.referenceNo, entry.notes, entry.runningBalance])]
        .map((row) => row.map(escape).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `accounting-ledger-${fromDate || 'all'}-to-${toDate || 'all'}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success('Ledger CSV exported');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const setupDefaultAccounts = async () => {
    setSaving(true);
    try {
      await Promise.all([
        fetch('/api/accounting/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Main Cash in Hand', accountType: 'CASH', openingBalance: 0 }),
        }),
        fetch('/api/accounting/accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Business Bank Account', accountType: 'BANK', openingBalance: 0 }),
        }),
      ]);
      toast.success('Default Cash & Bank accounts created!');
      await load();
    } catch (err) {
      toast.error('Failed to setup default accounts');
    } finally {
      setSaving(false);
    }
  };

  const saveAccount = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/accounting/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accountForm),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Could not add account');
      toast.success('Account added');
      setAccountForm({ name: '', accountType: 'CASH', openingBalance: '0' });
      setShowAccount(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const saveEntry = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const url = editingId
        ? `/api/accounting/transactions/${editingId}`
        : '/api/accounting/transactions';
      const method = editingId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Could not save transaction');

      toast.success(
        editingId
          ? 'Transaction updated'
          : form.direction === 'TRANSFER'
          ? 'Account transfer recorded'
          : 'Transaction recorded'
      );
      setShowEntry(false);
      setEditingId(null);
      setForm(blankEntry('OUT'));
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const selectedParty = parties.find((party) => party.id === form.partyId);

  return (
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <header className="glass-card p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl flex flex-col lg:flex-row justify-between gap-4 lg:items-center print:hidden">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400 font-extrabold">
            Daily Cashbook &amp; Bank Balancing (Rojmel)
          </p>
          <h1 className="mt-1 text-2xl font-extrabold flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-emerald-600" /> Daily Accounting Ledger
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track where money came from (Bank / Cheque / Whose Cheque), whom you paid, and daily Opening → Closing balance.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowAccount(true)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            + Add Account
          </button>
          <button
            onClick={() => openNewEntry('IN')}
            disabled={!accounts.length}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition"
          >
            <ArrowDownLeft className="w-4 h-4" /> Money IN (Received)
          </button>
          <button
            onClick={() => openNewEntry('OUT')}
            disabled={!accounts.length}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition"
          >
            <ArrowUpRight className="w-4 h-4" /> Money OUT (Paid)
          </button>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Export the filtered register to CSV"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white px-3.5 py-2.5 text-xs font-bold transition"
            title="Print Daily Cashbook"
          >
            <Printer className="w-4 h-4 text-amber-400" /> Print
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Setup Banner when no accounts exist */}
      {!loading && accounts.length === 0 && (
        <div className="glass-card p-6 rounded-3xl border border-amber-500/30 bg-amber-500/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-extrabold text-base text-slate-900 dark:text-white">
              Start Your Daily Cashbook in 1 Click
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Create your Cash in Hand and Bank accounts to start tracking money received, cheques, and daily payments.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={setupDefaultAccounts}
              disabled={saving}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition"
            >
              {saving ? 'Creating...' : 'Create Main Cash & Bank Accounts'}
            </button>
            <button
              onClick={() => setShowAccount(true)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
            >
              Custom Account
            </button>
          </div>
        </div>
      )}

      {/* Live Cash & Bank Account Cards */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilterAccount('ALL')}
          className={`text-left glass-card rounded-2xl p-4 border transition ${
            filterAccount === 'ALL'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
          }`}
        >
          <div className="text-[10px] uppercase font-bold tracking-wider text-slate-500">
            Total Cash &amp; Bank (Live)
          </div>
          <div className="text-xl font-extrabold mt-2 font-mono text-slate-900 dark:text-white">
            {money(totalBalance)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Across {accounts.length} active account(s)</div>
        </button>

        {accounts.map((account) => (
          <button
            type="button"
            key={account.id}
            onClick={() => setFilterAccount(filterAccount === account.id ? 'ALL' : account.id)}
            className={`text-left glass-card rounded-2xl p-4 border transition ${
              filterAccount === account.id
                ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
            }`}
          >
            <div className="flex justify-between items-start">
              <div className="text-[10px] uppercase font-bold tracking-wider text-slate-500">
                {account.accountType === 'BANK' ? 'Bank' : 'Cash'} Balance
              </div>
              {account.accountType === 'BANK' ? (
                <Banknote className="w-4 h-4 text-blue-500" />
              ) : (
                <Wallet className="w-4 h-4 text-emerald-500" />
              )}
            </div>
            <div className="text-xl font-extrabold mt-2 font-mono text-slate-900 dark:text-white">
              {money(account.balance)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 truncate">{account.name}</div>
          </button>
        ))}
      </section>

      {/* Daily Accounting Balancing Strip (Opening + IN - OUT = Closing) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-card rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
          <div className="text-[10px] uppercase font-bold tracking-wider text-slate-500">
            Opening Balance {fromDate ? `(${new Date(fromDate).toLocaleDateString('en-IN')})` : ''}
          </div>
          <div className="text-lg font-extrabold mt-1 font-mono text-slate-900 dark:text-white">
            {money(summary.openingBalance)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Balance before period</div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-emerald-500/30 bg-emerald-500/5">
          <div className="text-[10px] uppercase font-bold tracking-wider text-emerald-700 dark:text-emerald-400">
            Total Money IN (+)
          </div>
          <div className="text-lg font-extrabold mt-1 font-mono text-emerald-600 dark:text-emerald-400">
            + {money(summary.totalIn)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Brought / Received / Cheques</div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-rose-500/30 bg-rose-500/5">
          <div className="text-[10px] uppercase font-bold tracking-wider text-rose-700 dark:text-rose-400">
            Total Money OUT (-)
          </div>
          <div className="text-lg font-extrabold mt-1 font-mono text-rose-600 dark:text-rose-400">
            - {money(summary.totalOut)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Paid / Given to People</div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-amber-500/40 bg-amber-500/10">
          <div className="text-[10px] uppercase font-bold tracking-wider text-amber-700 dark:text-amber-300">
            Closing Balance (=)
          </div>
          <div className="text-lg font-extrabold mt-1 font-mono text-slate-900 dark:text-white">
            {money(summary.closingBalance)}
          </div>
          <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">
            Opening + IN − OUT
          </div>
        </div>
      </section>

      {/* Transaction Register + Filters */}
      <section className="glass-card rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 sm:p-5 space-y-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-col lg:flex-row gap-3 justify-between lg:items-center">
            <div>
              <h2 className="font-extrabold text-base">Daily Transaction Register</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Showing {visibleEntries.length} posted entry(s)
                {fromDate && toDate
                  ? ` from ${new Date(fromDate).toLocaleDateString('en-IN')} to ${new Date(toDate).toLocaleDateString('en-IN')}`
                  : ' (All dates)'}
              </p>
            </div>

            {/* Date Presets + Custom Date Pickers */}
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <div className="flex items-center bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px] font-bold">
                {[
                  ['TODAY', 'Today'],
                  ['YESTERDAY', 'Yesterday'],
                  ['MONTH', 'This Month'],
                  ['ALL', 'All Dates'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyDatePreset(key)}
                    className={`px-2.5 py-1 rounded-lg transition ${
                      datePreset === key
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setDatePreset('CUSTOM');
                    setFromDate(e.target.value);
                  }}
                  className="app-input py-1.5 px-2.5 text-xs w-auto"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setDatePreset('CUSTOM');
                    setToDate(e.target.value);
                  }}
                  className="app-input py-1.5 px-2.5 text-xs w-auto"
                />
              </div>
            </div>
          </div>

          {/* Search + Account + Type Filter */}
          <div className="flex flex-col sm:flex-row gap-2.5 justify-between items-stretch sm:items-center print:hidden">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search person, whose cheque, cheque no, notes..."
                className="app-input app-input-with-icon text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="app-select text-xs min-w-32"
              >
                <option value="ALL">All Types</option>
                <option value="IN">Money IN Only</option>
                <option value="OUT">Money OUT Only</option>
                <option value="CHEQUE">Cheques Only</option>
              </select>

              <select
                value={filterAccount}
                onChange={(e) => setFilterAccount(e.target.value)}
                className="app-select text-xs min-w-40"
              >
                <option value="ALL">All Accounts</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>

              <button
                onClick={load}
                className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Refresh"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading ledger…</div>
        ) : visibleEntries.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 space-y-2">
            <p>No transactions found for this filter.</p>
            {datePreset !== 'ALL' && (
              <button
                type="button"
                onClick={() => applyDatePreset('ALL')}
                className="text-xs font-bold text-emerald-600 hover:underline"
              >
                View All Dates
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[860px]">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500 bg-slate-50/70 dark:bg-slate-900/60">
                <tr>
                  <th className="p-3 sm:p-4">Date</th>
                  <th className="p-3 sm:p-4">Person / Source / Details</th>
                  <th className="p-3 sm:p-4">Account</th>
                  <th className="p-3 sm:p-4">Mode / Cheque</th>
                  <th className="p-3 sm:p-4">Cheque State</th>
                  <th className="p-3 sm:p-4 text-right">Money In (+)</th>
                  <th className="p-3 sm:p-4 text-right">Money Out (-)</th>
                  <th className="p-3 sm:p-4 text-right">Balance (₹)</th>
                  <th className="p-3 sm:p-4 text-center print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {visibleEntries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="text-xs hover:bg-slate-50/60 dark:hover:bg-slate-900/40"
                  >
                    <td className="p-3 sm:p-4 whitespace-nowrap">
                      {new Date(entry.date).toLocaleDateString('en-IN')}
                    </td>
                    <td className="p-3 sm:p-4">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {entry.personName || entry.party?.name || entry.category}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {entry.category}
                        {entry.notes ? ` · ${entry.notes}` : ''}
                      </div>
                      {entry.checkOwner && (
                        <div className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[10px] font-semibold">
                          Cheque of: {entry.checkOwner}
                        </div>
                      )}
                    </td>
                    <td className="p-3 sm:p-4 font-medium">{entry.account?.name}</td>
                    <td className="p-3 sm:p-4">
                      <span className="font-semibold">{entry.paymentMode}</span>
                      {entry.checkNumber ? ` · #${entry.checkNumber}` : ''}
                      {entry.referenceNo ? (
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Ref: {entry.referenceNo}
                        </div>
                      ) : null}
                    </td>
                    <td className="p-3 sm:p-4">
                      {entry.chequeStatus && entry.chequeStatus !== 'NOT_APPLICABLE' ? (
                        <span className={`rounded-full px-2 py-1 text-[9px] font-extrabold ${entry.chequeStatus === 'PENDING' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : entry.chequeStatus === 'BOUNCED' ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'}`}>
                          {entry.chequeStatus}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="p-3 sm:p-4 text-right font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {entry.direction === 'IN'
                        ? ['PENDING', 'BOUNCED'].includes(entry.chequeStatus)
                          ? <span className="text-amber-700 dark:text-amber-300">{money(entry.amount)} · {entry.chequeStatus}</span>
                          : money(entry.amount)
                        : '—'}
                    </td>
                    <td className="p-3 sm:p-4 text-right font-bold font-mono text-rose-600 dark:text-rose-400">
                      {entry.direction === 'OUT' ? money(entry.amount) : '—'}
                    </td>
                    <td className="p-3 sm:p-4 text-right font-bold font-mono text-slate-900 dark:text-white">
                      {money(entry.runningBalance)}
                    </td>
                    <td className="p-3 sm:p-4 text-center print:hidden">
                      <div className="flex items-center justify-center gap-1.5">
                        {entry.direction === 'IN' && entry.paymentMode === 'CHEQUE' && entry.chequeStatus === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => {
                              setClearingEntry(entry);
                              setClearAccountId(accounts.find((account) => account.accountType === 'CASH')?.id || accounts[0]?.id || '');
                            }}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2 py-1.5 text-[10px] font-bold text-white whitespace-nowrap"
                          >
                            Cash / deposit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditEntry(entry)}
                          className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/20 transition"
                          title="Edit Transaction"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(entry)}
                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 transition"
                          title="Cancel / Delete Transaction"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Transaction Modal */}
      {showEntry && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm p-4 flex items-center justify-center">
          <form
            onSubmit={saveEntry}
            className="glass-modal w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
          >
            <div className="flex justify-between items-start">
              <div>
                <div className="text-[10px] uppercase font-extrabold tracking-widest text-emerald-600">
                  Daily Cashbook Entry
                </div>
                <h2 className="font-extrabold text-xl mt-1">
                  {editingId ? 'Edit Transaction' : 'Record Daily Transaction'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowEntry(false);
                  setEditingId(null);
                }}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                ['OUT', 'Paid / Given (Money OUT)'],
                ['IN', 'Received / Brought (Money IN)'],
                ['TRANSFER', 'Bank ↔ Cash Transfer'],
              ].map(([value, label]) => {
                const disabled =
                  Boolean(editingId) &&
                  ((editingTransferPair && value !== 'TRANSFER') ||
                    (!editingTransferPair && value === 'TRANSFER'));
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={disabled}
                    onClick={() => update('direction', value)}
                    className={`rounded-xl border p-2.5 text-[11px] font-bold transition disabled:opacity-40 ${
                      form.direction === value
                        ? value === 'OUT'
                          ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : value === 'IN'
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-[11px] font-bold">
                Date *
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => update('date', e.target.value)}
                  className="app-input mt-1"
                />
              </label>
              <label className="text-[11px] font-bold">
                Amount (₹) *
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={form.amount}
                  onChange={(e) => update('amount', e.target.value)}
                  placeholder="e.g. 10000"
                  className="app-input mt-1 font-mono font-bold"
                />
              </label>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="text-[11px] font-bold">
                {form.direction === 'TRANSFER' ? 'From Account *' : form.direction === 'IN' && form.paymentMode === 'CHEQUE' ? 'Expected account after cheque is cashed / deposited *' : 'Cash / Bank Account *'}
                <select
                  required
                  value={form.accountId}
                  onChange={(e) => update('accountId', e.target.value)}
                  className="app-select mt-1"
                >
                  <option value="">Choose account</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({money(a.balance)})
                    </option>
                  ))}
                </select>
              </label>

              {form.direction === 'TRANSFER' ? (
                <label className="text-[11px] font-bold">
                  To Account *
                  <select
                    required
                    value={form.destinationAccountId}
                    onChange={(e) => update('destinationAccountId', e.target.value)}
                    className="app-select mt-1"
                  >
                    <option value="">Choose destination</option>
                    {accounts
                      .filter((a) => a.id !== form.accountId)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({money(a.balance)})
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                <label className="text-[11px] font-bold">
                  {form.direction === 'IN'
                    ? 'Brought From / Received From (Person or Bank)'
                    : 'Paid To / Given To (Whom did you give?)'}
                  <input
                    value={form.personName}
                    onChange={(e) => update('personName', e.target.value)}
                    placeholder={
                      form.direction === 'IN'
                        ? 'e.g. SBI Cheque, Ramesh Traders, Self Bank'
                        : 'e.g. Suresh (₹10,000), Driver, Shop Expense'
                    }
                    className="app-input mt-1"
                  />
                </label>
              )}
            </div>

            {form.direction !== 'TRANSFER' && (
              <label className="block text-[11px] font-bold">
                Link to Registered Farmer, Customer, or Supplier (Optional)
                <select
                  value={form.partyId}
                  onChange={(e) => {
                    update('partyId', e.target.value);
                    const found = parties.find((party) => party.id === e.target.value);
                    if (found) update('personName', found.name);
                  }}
                  className="app-select mt-1"
                >
                  <option value="">Cashbook only — do not update Party Khaata</option>
                  {parties.map((party) => (
                    <option key={party.id} value={party.id}>
                      {party.name} ({party.partyCode})
                    </option>
                  ))}
                </select>
                {selectedParty && (
                  <span className="block mt-1 text-[10px] text-emerald-600">
                    This {form.direction === 'OUT' ? 'payment' : 'receipt'} will also appear in{' '}
                    {selectedParty.name}’s payment history and Khaata ledger.
                  </span>
                )}
              </label>
            )}

            {form.direction !== 'TRANSFER' && (
              <>
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className="text-[11px] font-bold">
                    Category / Purpose
                    <input
                      value={form.category}
                      onChange={(e) => update('category', e.target.value)}
                      placeholder={
                        form.direction === 'IN'
                          ? 'Bank withdrawal, Cheque deposit, Cash receipt…'
                          : 'Farmer payment, Labour, Diesel, Personal…'
                      }
                      className="app-input mt-1"
                    />
                  </label>
                  <label className="text-[11px] font-bold">
                    Payment Method *
                    <select
                      value={form.paymentMode}
                      onChange={(e) => update('paymentMode', e.target.value)}
                      className="app-select mt-1"
                    >
                      <option value="CASH">Cash</option>
                      <option value="CHEQUE">Cheque</option>
                      <option value="BANK_TRANSFER">Bank Transfer / NEFT / RTGS</option>
                      <option value="UPI">UPI / PhonePe / GPay</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </label>
                </div>

                {form.paymentMode === 'CHEQUE' && (
                  <>
                  <div className="grid sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-amber-500/5 border border-amber-500/20">
                    <label className="text-[11px] font-bold">
                      Cheque Number
                      <input
                        value={form.checkNumber}
                        onChange={(e) => update('checkNumber', e.target.value)}
                        placeholder="e.g. 458921"
                        className="app-input mt-1"
                      />
                    </label>
                    <label className="text-[11px] font-bold">
                      Whose Cheque? (Account Holder / Party)
                      <input
                        value={form.checkOwner}
                        onChange={(e) => update('checkOwner', e.target.value)}
                        placeholder="e.g. Purvanchal Mill / Self SBI"
                        className="app-input mt-1"
                      />
                    </label>
                  </div>
                  {form.direction === 'IN' && <p className="text-[10px] text-amber-700 dark:text-amber-300">Received cheques stay pending and do not change your live balance until you mark them cashed or deposited.</p>}
                  </>
                )}
              </>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block text-[11px] font-bold">
                UTR / Reference No (Optional)
                <input
                  value={form.referenceNo}
                  onChange={(e) => update('referenceNo', e.target.value)}
                  placeholder="Optional ref / slip no"
                  className="app-input mt-1"
                />
              </label>
              <label className="block text-[11px] font-bold">
                Notes / Remarks
                <input
                  value={form.notes}
                  onChange={(e) => update('notes', e.target.value)}
                  placeholder="Optional details"
                  className="app-input mt-1"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => {
                  setShowEntry(false);
                  setEditingId(null);
                }}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-5 py-2 text-xs font-bold text-white"
              >
                {saving ? 'Saving…' : editingId ? 'Update Transaction' : 'Save Transaction'}
              </button>
            </div>
          </form>
        </div>
      )}

      {clearingEntry && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm p-4 flex items-center justify-center">
          <form onSubmit={clearCheque} className="glass-modal w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-emerald-600 font-extrabold">Cheque received</div>
              <h2 className="font-extrabold text-lg mt-1">Where did the money go?</h2>
              <p className="text-xs text-slate-500 mt-1">{clearingEntry.checkNumber ? `Cheque #${clearingEntry.checkNumber}` : 'Cheque'} · {clearingEntry.checkOwner || clearingEntry.personName || 'Issuer not entered'} · {money(clearingEntry.amount)}</p>
            </div>
            <label className="block text-[11px] font-bold">Cash or bank account that received the money<select required value={clearAccountId} onChange={(event) => setClearAccountId(event.target.value)} className="app-select mt-1"><option value="">Choose account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} ({account.accountType})</option>)}</select></label>
            <p className="text-[10px] text-slate-500">Choosing a cash account marks the cheque as cashed. Choosing a bank account marks it deposited and cleared. The balance updates only now.</p>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setClearingEntry(null)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold">Not yet</button><button disabled={saving || !clearAccountId} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white">Confirm received</button></div>
          </form>
        </div>
      )}

      {/* Add Account Modal */}
      {showAccount && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm p-4 flex items-center justify-center">
          <form
            onSubmit={saveAccount}
            className="glass-modal w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex justify-between items-center">
              <h2 className="font-extrabold text-lg">Add Cash or Bank Account</h2>
              <button
                type="button"
                onClick={() => setShowAccount(false)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block text-[11px] font-bold">
              Account Name *
              <input
                required
                value={accountForm.name}
                onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
                placeholder="Main Cash, SBI Current Account…"
                className="app-input mt-1"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-[11px] font-bold">
                Type *
                <select
                  value={accountForm.accountType}
                  onChange={(e) => setAccountForm({ ...accountForm, accountType: e.target.value })}
                  className="app-select mt-1"
                >
                  <option value="CASH">Cash</option>
                  <option value="BANK">Bank</option>
                </select>
              </label>
              <label className="text-[11px] font-bold">
                Opening Balance (₹)
                <input
                  type="number"
                  step="0.01"
                  value={accountForm.openingBalance}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, openingBalance: e.target.value })
                  }
                  className="app-input mt-1 font-mono"
                />
              </label>
            </div>
            <p className="text-[10px] text-slate-500">
              Opening balance is the starting cash/bank amount on the day you begin using this ledger.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAccount(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white"
              >
                Save Account
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
