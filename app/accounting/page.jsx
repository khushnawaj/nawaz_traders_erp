'use client';
import HeaderIllustration from '@/components/common/HeaderIllustration';
import { CardIllustration } from '@/components/common/HeaderIllustration';
import { confirmAction } from '@/lib/confirmAction';
import DocumentActions from '@/components/common/DocumentActions';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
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
import { businessDate, shiftBusinessDate } from '@/lib/accountingDates';

const today = () => businessDate();
const yesterday = () => shiftBusinessDate(today(), -1);
const monthStart = () => `${today().slice(0, 7)}-01`;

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
  const [dailySummaries, setDailySummaries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const requestId = useRef(0);
  const [parties, setParties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [filterAccount, setFilterAccount] = useState('ALL');
  const [datePreset, setDatePreset] = useState('TODAY'); // TODAY, YESTERDAY, MONTH, ALL, CUSTOM
  const [fromDate, setFromDate] = useState(today());
  const [toDate, setToDate] = useState(today());
  const [searchText, setSearchText] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filterDirection, setFilterDirection] = useState('ALL');
  const [filterMode, setFilterMode] = useState('ALL');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  // Modals & Editing State
  const [showEntry, setShowEntry] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingTransferPair, setEditingTransferPair] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showAccountsManager, setShowAccountsManager] = useState(false);
  const [accountEditingId, setAccountEditingId] = useState(null);
  const [deletingAccountId, setDeletingAccountId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => blankEntry('OUT'));
  const [accountForm, setAccountForm] = useState({ name: '', accountType: 'CASH', openingBalance: '0' });

  const applyDatePreset = (preset) => {
    setPage(1);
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
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (filterAccount !== 'ALL') params.set('accountId', filterAccount);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      if (appliedSearch) params.set('search', appliedSearch);
      if (filterDirection !== 'ALL') params.set('direction', filterDirection);
      if (filterMode !== 'ALL') params.set('mode', filterMode);
      params.set('page', String(page));

      const [accountRes, entryRes] = await Promise.all([
        fetch('/api/accounting/accounts'),
        fetch(`/api/accounting/transactions?${params.toString()}`),
      ]);

      const [accountJson, entryJson] = await Promise.all([
        accountRes.json(),
        entryRes.json(),
      ]);

      if (currentRequest !== requestId.current) return;
      if (!accountJson.success) throw new Error(accountJson.error || 'Could not load accounts');
      if (!entryJson.success) throw new Error(entryJson.error || 'Could not load transactions');

      setAccounts(accountJson.data);
      setEntries(entryJson.data);
      setDailySummaries(entryJson.dailySummaries || []);
      setSummary(entryJson.summary);
      setPagination(entryJson.pagination || { page: 1, pages: 1, total: entryJson.data.length });
      if (entryJson.pagination && page > entryJson.pagination.pages) setPage(entryJson.pagination.pages);
      setForm((current) => ({
        ...current,
        accountId: current.accountId || accountJson.data[0]?.id || '',
        destinationAccountId: current.destinationAccountId || accountJson.data[1]?.id || '',
      }));
    } catch (err) {
      if (currentRequest === requestId.current) {
        setError(err.message || 'Could not load accounting data');
        setSummary(null);
        setEntries([]);
        setDailySummaries([]);
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [filterAccount, fromDate, toDate, appliedSearch, filterDirection, filterMode, page]);

  useEffect(() => {
    let active = true;
    fetch('/api/parties?role=ALL').then((res) => res.json())
      .then((json) => { if (active && json.success) setParties(json.data || []); })
      .catch(() => { if (active) toast.error('Could not load the party list.'); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(searchText.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  useEffect(() => {
    setPage(1);
  }, [filterAccount, fromDate, toDate, filterDirection, filterMode]);

  const totalBalance = useMemo(
    () => accounts.reduce((sum, account) => sum + Number(account.balance || 0), 0),
    [accounts]
  );

  const visibleEntries = entries;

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

  const openEditEntry = async (entry) => {
    const isTransfer = Boolean(entry.transferGroupId);

    let accountId = entry.accountId;
    let destinationAccountId = '';
    if (isTransfer) {
      let sibling;
      try {
        const query = new URLSearchParams({ transferGroupId: entry.transferGroupId, all: 'true' });
        const response = await fetch(`/api/accounting/transactions?${query}`);
        const json = await response.json();
        if (!response.ok || !json.success) throw new Error(json.error || 'Could not load transfer.');
        sibling = json.data.find((item) => item.id !== entry.id && item.direction !== entry.direction);
        if (!sibling) throw new Error('This transfer is missing its other entry.');
      } catch (error) {
        toast.error(error.message);
        return;
      }
      if (entry.direction === 'OUT') {
        accountId = entry.accountId;
        destinationAccountId = sibling.accountId;
      } else {
        accountId = sibling.accountId;
        destinationAccountId = entry.accountId;
      }
    }

    setEditingId(entry.id);
    setEditingTransferPair(isTransfer);
    setForm({
      date: businessDate(entry.date),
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
    if (!(await confirmAction({ title: 'Cancel transaction?', description: msg, confirmLabel: 'Cancel transaction', tone: 'danger' }))) return;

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

  const fetchExportLedger = async () => {
      const params = new URLSearchParams({ all: 'true' });
      if (filterAccount !== 'ALL') params.set('accountId', filterAccount);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      if (appliedSearch) params.set('search', appliedSearch);
      if (filterDirection !== 'ALL') params.set('direction', filterDirection);
      if (filterMode !== 'ALL') params.set('mode', filterMode);
      const response = await fetch(`/api/accounting/transactions?${params.toString()}`);
      const json = await response.json();
      if (!json.success) throw new Error(json.error || 'Could not export ledger');
      return json;
  };

  const getLedgerDocument = async () => {
    const { data: rows, summary } = await fetchExportLedger();
    const documentRoot = document.createElement('article');
    const addText = (tag, value, parent = documentRoot) => {
      const node = document.createElement(tag);
      node.textContent = String(value ?? '');
      parent.appendChild(node);
      return node;
    };
    addText('h1', 'Nawaz Traders — Cashbook');
    addText('p', (fromDate || 'Beginning') + ' to ' + (toDate || 'Present'));
    if (summary) addText('p', 'Opening ' + money(summary.openingBalance) + ' · In ' + money(summary.totalIn) + ' · Out ' + money(summary.totalOut) + ' · Closing ' + money(summary.closingBalance));
    addText('p', 'Summary covers the selected period and account. Rows reflect the applied filters.');
    const table = document.createElement('table');
    documentRoot.appendChild(table);
    const heading = document.createElement('tr');
    table.appendChild(heading);
    ['Date', 'Direction', 'Amount', 'Account', 'Party', 'Method', 'Reference', 'Notes', 'Balance'].forEach((value) => addText('th', value, heading));
    rows.forEach((entry) => {
      const row = document.createElement('tr');
      table.appendChild(row);
      [businessDate(entry.date), entry.direction, money(entry.amount), entry.account?.name, entry.personName || entry.party?.name, entry.paymentMode, entry.checkNumber || entry.referenceNo, entry.notes, money(entry.runningBalance)]
        .forEach((value) => addText('td', value, row));
    });
    return documentRoot;
  };

  const exportCsv = async () => {
    try {
      const { data: rows } = await fetchExportLedger();
      const columns = ['Date', 'Direction', 'Amount', 'Account', 'Person / Party', 'Category', 'Payment method', 'Cheque number', 'Cheque owner', 'Reference', 'Notes', 'Running balance'];
      const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
      const csv = [columns, ...rows.map((entry) => [businessDate(entry.date), entry.direction, entry.amount, entry.account?.name, entry.personName || entry.party?.name, entry.category, entry.paymentMode, entry.checkNumber, entry.checkOwner, entry.referenceNo, entry.notes, entry.runningBalance])]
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
      const responses = await Promise.all([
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
      const results = await Promise.all(responses.map((response) => response.json()));
      const failed = results.find((result) => !result.success);
      await load();
      if (failed) throw new Error(failed.error || 'Could not create all default accounts.');
      toast.success('Default Cash & Bank accounts created!');
    } catch (err) {
      toast.error(err.message || 'Failed to setup default accounts');
    } finally {
      setSaving(false);
    }
  };

  const saveAccount = async (event) => {
    event.preventDefault();
    if (accountEditingId && !(await confirmAction({
      title: 'Update account?',
      description: 'Changing account details or its opening balance may affect the ledger.',
      confirmLabel: 'Update account',
    }))) return;
    setSaving(true);
    try {
      const editing = Boolean(accountEditingId);
      const res = await fetch(editing ? `/api/accounting/accounts/${accountEditingId}` : '/api/accounting/accounts', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accountForm),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Could not add account');
      toast.success(editing ? 'Account updated' : 'Account added');
      setAccountForm({ name: '', accountType: 'CASH', openingBalance: '0' });
      setAccountEditingId(null);
      setShowAccount(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openAddAccount = () => {
    setAccountEditingId(null);
    setAccountForm({ name: '', accountType: 'CASH', openingBalance: '0' });
    setShowAccountsManager(false);
    setShowAccount(true);
  };

  const openEditAccount = (account) => {
    setAccountEditingId(account.id);
    setAccountForm({ name: account.name, accountType: account.accountType, openingBalance: String(account.openingBalance ?? 0) });
    setShowAccountsManager(false);
    setShowAccount(true);
  };

  const deleteAccount = async (account) => {
    const hasHistory = (account._count?.entries || 0) > 0;
    if (!(await confirmAction({
      title: hasHistory ? 'Archive account?' : 'Delete account?',
      description: hasHistory
        ? `Archive ${account.name}? Its past transactions will remain in the ledger.`
        : `Delete unused account ${account.name}?`,
      confirmLabel: hasHistory ? 'Archive account' : 'Delete account', tone: 'danger',
    }))) return;
    setDeletingAccountId(account.id);
    try {
      const res = await fetch(`/api/accounting/accounts/${account.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Could not delete account.');
      toast.success(json.message);
      if (filterAccount === account.id) setFilterAccount('ALL');
      await load();
    } catch (err) {
      toast.error(err.message || 'Could not delete account.');
    } finally {
      setDeletingAccountId(null);
    }
  };

  const saveEntry = async (event) => {
    event.preventDefault();
    if (!(await confirmAction({
      title: editingId ? 'Update transaction?' : 'Record transaction?',
      description: 'This will change the accounting ledger and account balances.',
      confirmLabel: editingId ? 'Update transaction' : 'Record transaction',
    }))) return;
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
      // A backdated entry falls outside the default Today filter. Move the
      // register to its date and clear filters that could hide the saved row.
      setDatePreset('CUSTOM');
      setFromDate(form.date);
      setToDate(form.date);
      setFilterAccount('ALL');
      setFilterDirection('ALL');
      setFilterMode('ALL');
      setSearchText('');
      setAppliedSearch('');
      setPage(1);
      setRefreshKey((current) => current + 1);
      setForm(blankEntry('OUT'));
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
      <header className="header-art-host header-art-soft flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <HeaderIllustration kind="ledger" />
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Cashbook</h1>
          <p className="mt-0.5 text-xs text-slate-500">Cash and bank balance, receipts, and payments</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowAccountsManager(true)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
            Accounts
          </button>
          <button onClick={exportCsv} className="rounded-xl border border-slate-300 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800" title="Export CSV" aria-label="Export CSV">
            <Download className="h-4 w-4" />
          </button>
          <DocumentActions getDocument={getLedgerDocument} title="Cashbook" />
          <button onClick={() => openNewEntry('IN')} disabled={!accounts.length} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-600 disabled:opacity-50">
            <Plus className="h-4 w-4" /> Add transaction
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Setup Banner when no accounts exist */}
      {!loading && !error && accounts.length === 0 && (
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
              onClick={openAddAccount}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
            >
              Custom Account
            </button>
          </div>
        </div>
      )}

      {/* Live Cash & Bank Account Cards */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setFilterAccount('ALL')}
          className={`text-left rounded-2xl p-3 border bg-white/80 dark:bg-slate-900/70 transition ${
            filterAccount === 'ALL'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
          }`}
        >
          <div className="text-[10px] font-semibold text-slate-500">
            Active accounts balance
          </div>
          <div className="text-lg font-bold mt-1 font-mono text-slate-900 dark:text-white">
            {money(totalBalance)}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">{accounts.length} active account(s)</div>
        </button>

        {accounts.map((account) => (
          <button
            type="button"
            key={account.id}
            onClick={() => setFilterAccount(filterAccount === account.id ? 'ALL' : account.id)}
            className={`text-left rounded-2xl p-3 border bg-white/80 dark:bg-slate-900/70 transition ${
              filterAccount === account.id
                ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
            }`}
          >
            <div className="flex justify-between items-start">
              <div className="truncate text-[10px] font-semibold text-slate-500">
                {account.name}
              </div>
              {account.accountType === 'BANK' ? (
                <Banknote className="w-4 h-4 text-blue-500" />
              ) : (
                <Wallet className="w-4 h-4 text-emerald-500" />
              )}
            </div>
            <div className="mt-1 text-lg font-bold font-mono text-slate-900 dark:text-white">
              {money(account.balance)}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">{account.accountType === 'BANK' ? 'Bank' : 'Cash'}</div>
          </button>
        ))}
      </section>

      <section aria-label="Period balance overview" className="space-y-3 print:break-inside-avoid">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Period overview</h2>
          <p className="text-xs text-slate-500">
            {fromDate || toDate ? `${fromDate || 'Beginning'} to ${toDate || 'Today onward'}` : 'All dates'} · {filterAccount === 'ALL' ? 'All accounts, including archived' : accounts.find((account) => account.id === filterAccount)?.name || 'Selected account'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Opening balance', summary?.openingBalance, 'text-slate-900 dark:text-white'],
            ['Money in', summary?.totalIn, 'text-emerald-700 dark:text-emerald-400'],
            ['Money out', summary?.totalOut, 'text-rose-700 dark:text-rose-400'],
            ['Closing balance', summary?.closingBalance, 'text-slate-900 dark:text-white'],
          ].map(([label, value, color]) => (
            <div key={label} className={`card-art-host card-art-metric card-art-compact rounded-2xl border p-3 sm:p-4 ${label === 'Closing balance' ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
              <CardIllustration kind={label === 'Closing balance' ? 'ledger' : 'coins'} />
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{label}</p>
              <p className={`mt-1 break-words font-mono text-sm font-bold sm:text-lg ${color}`}>{loading || !summary ? '—' : money(value)}</p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Period totals include transfers. Search and transaction filters apply to the register below.</p>
        {!loading && summary?.closingBalance < 0 && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
            Closing balance is negative. Review the opening balance and recorded payments for this period.
          </p>
        )}
      </section>

      <details className="group rounded-2xl border border-slate-200 bg-white/70 dark:border-slate-800 dark:bg-slate-900/50">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <span>Daily totals</span>
          <span className="text-xs font-normal text-slate-500">{dailySummaries.length} day(s) · Show</span>
        </summary>
        <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
        {dailySummaries.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 dark:bg-slate-900/50 p-4 text-xs text-slate-500">No transactions in this date range.</p>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {[...dailySummaries].reverse().map((day) => (
              <article key={day.date} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-white/60 dark:bg-slate-950/30">
                <div className="flex justify-between items-center gap-3">
                  <h3 className="font-extrabold text-sm">{new Date(`${day.date}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</h3>
                  <span className="text-[10px] text-slate-500">Opening {money(day.openingBalance)}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  <div><div className="text-[9px] uppercase tracking-wide text-slate-500">Received</div><div className="font-bold text-emerald-600 text-xs mt-0.5">{money(day.totalIn)}</div></div>
                  <div><div className="text-[9px] uppercase tracking-wide text-slate-500">Paid</div><div className="font-bold text-rose-600 text-xs mt-0.5">{money(day.totalOut)}</div></div>
                  <div><div className="text-[9px] uppercase tracking-wide text-slate-500">Left at close</div><div className="font-extrabold text-xs mt-0.5">{money(day.closingBalance)}</div></div>
                </div>
                {Object.keys(day.creditedByMethod || {}).length > 0 && <p className="text-[10px] text-slate-500 mt-3">IN: {Object.entries(day.creditedByMethod).map(([method, amount]) => `${method.replaceAll('_', ' ')} ${money(amount)}`).join(' · ')}</p>}
              </article>
            ))}
          </div>
        )}
        </div>
      </details>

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

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <select value={datePreset} onChange={(event) => applyDatePreset(event.target.value)} className="app-select w-auto min-w-32 text-xs">
                <option value="TODAY">Today</option>
                <option value="YESTERDAY">Yesterday</option>
                <option value="MONTH">This month</option>
                <option value="ALL">All dates</option>
                <option value="CUSTOM">Custom range</option>
              </select>
              {datePreset === 'CUSTOM' && (
                <div className="flex items-center gap-1.5">
                  <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} aria-label="From date" className="app-input w-auto px-2.5 py-1.5 text-xs" />
                  <span className="text-xs text-slate-400">to</span>
                  <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-label="To date" className="app-input w-auto px-2.5 py-1.5 text-xs" />
                </div>
              )}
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

              <select value={filterDirection} onChange={(e) => setFilterDirection(e.target.value)} aria-label="Transaction direction" className="app-select w-auto text-xs">
                <option value="ALL">All directions</option>
                <option value="IN">Money in</option>
                <option value="OUT">Money out</option>
              </select>
              <select value={filterMode} onChange={(e) => setFilterMode(e.target.value)} aria-label="Payment method" className="app-select w-auto text-xs">
                <option value="ALL">All methods</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank transfer</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">Cheque</option>
                <option value="TRANSFER">Account transfer</option>
                <option value="OTHER">Other</option>
              </select>

              {(searchText || filterDirection !== 'ALL' || filterMode !== 'ALL' || filterAccount !== 'ALL') && (
                <button type="button" onClick={() => {
                  setSearchText('');
                  setAppliedSearch('');
                  setFilterDirection('ALL');
                  setFilterMode('ALL');
                  setFilterAccount('ALL');
                  setPage(1);
                }} className="rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                  Clear filters
                </button>
              )}

              <button
                onClick={() => load()}
                className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Refresh"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {error ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Ledger could not be loaded. Use Refresh to try again.
          </div>
        ) : loading ? (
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
            <table className="w-full min-w-[720px] text-left">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500 bg-slate-50/70 dark:bg-slate-900/60">
                <tr>
                  <th className="p-3 sm:p-4">Date</th>
                  <th className="p-3 sm:p-4">Person / Source / Details</th>
                  <th className="p-3 sm:p-4">Account / Method</th>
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
                      {new Date(`${businessDate(entry.date)}T12:00:00+05:30`).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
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
                    <td className="p-3 sm:p-4">
                      <div className="font-medium">{entry.account?.name}</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {entry.paymentMode}{entry.checkNumber ? ` · #${entry.checkNumber}` : ''}{entry.referenceNo ? ` · Ref ${entry.referenceNo}` : ''}
                      </div>
                    </td>
                    <td className="p-3 sm:p-4 text-right font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {entry.direction === 'IN' ? money(entry.amount) : '—'}
                    </td>
                    <td className="p-3 sm:p-4 text-right font-bold font-mono text-rose-600 dark:text-rose-400">
                      {entry.direction === 'OUT' ? money(entry.amount) : '—'}
                    </td>
                    <td className="p-3 sm:p-4 text-right font-bold font-mono text-slate-900 dark:text-white">
                      {money(entry.runningBalance)}
                    </td>
                    <td className="p-3 sm:p-4 text-center print:hidden">
                      <div className="flex items-center justify-center gap-1.5">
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
        {!loading && !error && pagination.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800 print:hidden">
            <p className="text-xs text-slate-500">
              Showing {(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)} of {pagination.total}
            </p>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-lg border border-slate-300 px-3 text-xs font-semibold disabled:opacity-40 dark:border-slate-700">Previous</button>
              <span className="text-xs text-slate-500">{pagination.page} / {pagination.pages}</span>
              <button type="button" disabled={page >= pagination.pages} onClick={() => setPage((current) => current + 1)} className="rounded-lg border border-slate-300 px-3 text-xs font-semibold disabled:opacity-40 dark:border-slate-700">Next</button>
            </div>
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

      {showAccountsManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="glass-modal max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Cash & bank accounts</h2>
                <p className="mt-0.5 text-xs text-slate-500">Update account details or remove an account.</p>
              </div>
              <button type="button" onClick={() => setShowAccountsManager(false)} className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close accounts">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {accounts.map((account) => (
                <div key={account.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{account.name}</div>
                    <div className="text-[11px] text-slate-500">{account.accountType === 'BANK' ? 'Bank' : 'Cash'} · Balance {money(account.balance)}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button type="button" onClick={() => openEditAccount(account)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                      <Edit2 className="h-3 w-3" /> Edit
                    </button>
                    <button type="button" onClick={() => deleteAccount(account)} disabled={deletingAccountId === account.id} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40">
                      {deletingAccountId === account.id ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                      {account._count?.entries ? 'Archive' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))}
              {accounts.length === 0 && <p className="py-5 text-center text-xs text-slate-500">No active accounts.</p>}
            </div>
            <button type="button" onClick={openAddAccount} className="mt-3 w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-600">
              <Plus className="mr-1 inline h-3.5 w-3.5" /> Add account
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Account Modal */}
      {showAccount && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm p-4 flex items-center justify-center">
          <form
            onSubmit={saveAccount}
            className="glass-modal w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex justify-between items-center">
              <h2 className="font-extrabold text-lg">{accountEditingId ? 'Edit Cash or Bank Account' : 'Add Cash or Bank Account'}</h2>
              <button
                type="button"
                onClick={() => {
                  setShowAccount(false);
                  setAccountEditingId(null);
                }}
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
                  disabled={Boolean(accountEditingId && accounts.find((account) => account.id === accountEditingId)?._count?.entries)}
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
                onClick={() => {
                  setShowAccount(false);
                  setAccountEditingId(null);
                }}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white"
              >
                {accountEditingId ? 'Save Changes' : 'Save Account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
