'use client';

import { useState, useEffect } from 'react';
import { 
  Building2, 
  Receipt, 
  CreditCard, 
  FileText, 
  ArrowUpRight, 
  ArrowDownRight, 
  Printer, 
  Phone, 
  MapPin, 
  CheckCircle, 
  AlertCircle,
  Wheat,
  ShoppingBag,
  RefreshCw,
  Clock,
  Sparkles
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function CustomerPortalPage() {
  const [currentUser, setCurrentUser] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('invoices'); // invoices, payments, passbook
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  useEffect(() => {
    fetchPortalData();
  }, []);

  const fetchPortalData = async () => {
    setLoading(true);
    try {
      const resUser = await fetch('/api/auth/me');
      const dataUser = await resUser.json();

      if (!dataUser.success || !dataUser.user) {
        toast.error('Session expired. Please log in.');
        return;
      }

      setCurrentUser(dataUser.user);

      let partyId = dataUser.user.partyId;

      if (!partyId) {
        // Fallback: search party by phone or full name
        const searchQuery = dataUser.user.phone || dataUser.user.fullName;
        const resSearch = await fetch(`/api/parties?search=${encodeURIComponent(searchQuery)}`);
        const dataSearch = await resSearch.json();
        const partyList = dataSearch.data || dataSearch.parties || [];

        if (dataSearch.success && partyList.length > 0) {
          const matchedParty = partyList[0];
          partyId = matchedParty.id;
          // Self-link partyId for future fast loads
          fetch(`/api/users/${dataUser.user.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ partyId: matchedParty.id }),
          }).catch(() => {});
        } else {
          // Auto-create a Customer Party profile for this logged-in account
          const resCreate = await fetch('/api/parties', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: dataUser.user.fullName || dataUser.user.username,
              phone: dataUser.user.phone || '',
              roles: ['CUSTOMER'],
              openingBalance: 0,
              balanceType: 'RECEIVABLE',
            }),
          });
          const dataCreate = await resCreate.json();
          if (dataCreate.success && dataCreate.data) {
            partyId = dataCreate.data.id;
            fetch(`/api/users/${dataUser.user.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ partyId: dataCreate.data.id }),
            }).catch(() => {});
          }
        }
      }

      if (partyId) {
        const resParty = await fetch(`/api/parties/${partyId}`);
        const dataParty = await resParty.json();
        if (dataParty.success && dataParty.data) {
          setCustomer(dataParty.data);
        } else if (dataParty.success && dataParty.party) {
          setCustomer(dataParty.party);
        }
      }
    } catch (err) {
      console.error('Portal load error:', err);
      toast.error('Failed to load your account statement');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-4">
        <RefreshCw className="w-8 h-8 animate-spin text-emerald-600 mb-3" />
        <p className="text-xs text-slate-500 font-semibold font-outfit uppercase tracking-wider">
          Loading Your Secure Account Statement...
        </p>
      </div>
    );
  }

  const rawBalance = parseFloat(customer?.currentBalance ?? customer?.openingBalance ?? 0);
  // Negative balance convention = Customer owes money (Receivable)
  const isDue = rawBalance < 0 || (customer?.balanceType === 'RECEIVABLE' && rawBalance > 0);
  const outstandingDue = Math.abs(rawBalance);

  const salesList = customer?.sales || [];
  const paymentsList = customer?.payments || [];
  const ledgerEntries = customer?.ledgerEntries || [];

  const totalBilled = salesList.reduce((acc, s) => acc + (parseFloat(s.netAmount) || 0), 0);
  const totalPaid = paymentsList.reduce((acc, p) => acc + (parseFloat(p.amount) || 0), 0);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-5 animate-in fade-in duration-200 font-sans">
      {/* 1. Header Profile Banner */}
      <div className="glass-card p-4 sm:p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-md">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-slate-900 text-white font-black flex items-center justify-center font-outfit text-xl shadow-md shrink-0">
              {customer?.name ? customer.name.charAt(0).toUpperCase() : 'C'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 font-outfit flex items-center gap-1">
                  <Building2 className="w-3 h-3" /> Customer Portal
                </span>
                <span className="text-[11px] font-mono font-bold text-slate-400">
                  {customer?.partyCode || 'PRT-CUSTOMER'}
                </span>
              </div>
              <h1 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white font-outfit mt-0.5">
                {customer?.name || currentUser?.fullName || 'Valued Customer'}
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-medium mt-0.5 flex-wrap">
                {customer?.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3 text-slate-400" /> {customer.phone}
                  </span>
                )}
                {customer?.city && (
                  <span className="flex items-center gap-1">
                    • <MapPin className="w-3 h-3 text-slate-400" /> {customer.city}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => window.print()}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition flex items-center justify-center gap-1.5 font-outfit shadow-sm"
            >
              <Printer className="w-4 h-4" />
              <span>Print Statement</span>
            </button>
            <button
              onClick={fetchPortalData}
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Key Financial Balance Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4 font-outfit">
        <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 block mb-1">
            Total Billed Invoices
          </span>
          <div className="text-base sm:text-2xl font-black text-slate-900 dark:text-white font-bahi">
            ₹{totalBilled.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            {salesList.length} Invoices Recorded
          </span>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 block mb-1">
            Total Payments Made
          </span>
          <div className="text-base sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 font-bahi">
            ₹{totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            {paymentsList.length} Payment Receipts
          </span>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-amber-500/20 bg-amber-500/5">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 block mb-1">
            Current Outstanding Due
          </span>
          <div className="text-base sm:text-2xl font-black text-amber-600 dark:text-amber-400 font-bahi">
            ₹{outstandingDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <span className="text-[10px] text-amber-600/80 dark:text-amber-400/80 mt-0.5 block font-semibold">
            {isDue ? 'Remaining Balance' : 'Account Cleared'}
          </span>
        </div>

        <div className="glass-card p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 block mb-1">
            Account Status
          </span>
          <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 mt-1">
            {isDue ? (
              <>
                <Clock className="w-4 h-4 text-amber-500" />
                <span>Payment Due</span>
              </>
            ) : (
              <>
                <CheckCircle className="w-4 h-4 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400">All Cleared</span>
              </>
            )}
          </div>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            Nawaz Traders Robertsganj
          </span>
        </div>
      </div>

      {/* 3. Segmented Navigation Tabs */}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs font-bold font-outfit overflow-x-auto">
        <button
          onClick={() => setActiveTab('invoices')}
          className={`flex-1 py-2 sm:py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'invoices'
              ? 'bg-blue-600 text-white shadow-sm font-extrabold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Invoices &amp; Dispatches ({salesList.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('payments')}
          className={`flex-1 py-2 sm:py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'payments'
              ? 'bg-blue-600 text-white shadow-sm font-extrabold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Payments &amp; Receipts ({paymentsList.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('passbook')}
          className={`flex-1 py-2 sm:py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'passbook'
              ? 'bg-blue-600 text-white shadow-sm font-extrabold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Live Passbook Statement</span>
        </button>
      </div>

      {/* 4. Tab Content */}
      {/* TAB 1: INVOICES & PURCHASES */}
      {activeTab === 'invoices' && (
        <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-extrabold text-sm text-slate-900 dark:text-white font-outfit uppercase">
              Sales Invoices &amp; Dispatches Billed to You
            </h2>
            <span className="text-[10px] text-slate-400 font-mono">Official GST &amp; Mandi Invoices</span>
          </div>

          {salesList.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-outfit">
              No sales invoices found for your account.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-outfit">
                <thead className="bg-slate-50 dark:bg-slate-900/80 text-[10px] font-extrabold uppercase text-slate-500 border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Invoice #</th>
                    <th className="p-3">Commodity / Crop</th>
                    <th className="p-3 text-right">Qty (Qtl)</th>
                    <th className="p-3 text-right">Rate (₹)</th>
                    <th className="p-3 text-right">Total (₹)</th>
                    <th className="p-3 text-right">Paid (₹)</th>
                    <th className="p-3 text-right">Left Due (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {salesList.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/60 transition">
                      <td className="p-3 font-mono text-slate-500">
                        {new Date(sale.date || sale.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="p-3 font-mono font-bold text-blue-600 dark:text-blue-400">
                        {sale.invoiceNo}
                      </td>
                      <td className="p-3">
                        {sale.items?.map((item, idx) => (
                          <span key={idx} className="font-semibold text-slate-800 dark:text-slate-200 block">
                            {item.commodity?.localName || item.commodity?.name || 'Grain Item'}
                          </span>
                        ))}
                      </td>
                      <td className="p-3 text-right font-mono font-bold">
                        {sale.items?.reduce((acc, it) => acc + (parseFloat(it.quantity) || 0), 0).toFixed(2)}
                      </td>
                      <td className="p-3 text-right font-bahi">
                        ₹{(parseFloat(sale.items?.[0]?.rate) || 0).toFixed(2)}
                      </td>
                      <td className="p-3 text-right font-black font-bahi text-slate-900 dark:text-white">
                        ₹{(parseFloat(sale.netAmount) || 0).toFixed(2)}
                      </td>
                      <td className="p-3 text-right font-bahi text-emerald-600 dark:text-emerald-400">
                        ₹{(parseFloat(sale.receivedAmount) || 0).toFixed(2)}
                      </td>
                      <td className="p-3 text-right font-black font-bahi text-amber-600 dark:text-amber-400">
                        ₹{(parseFloat(sale.dueAmount) || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PAYMENTS & RECEIPT HISTORY */}
      {activeTab === 'payments' && (
        <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-extrabold text-sm text-slate-900 dark:text-white font-outfit uppercase">
              Payment Receipts &amp; Bank Credits (Jama)
            </h2>
            <span className="text-[10px] text-slate-400 font-mono">Credited to your Ledger</span>
          </div>

          {paymentsList.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-outfit">
              No payments recorded yet for your account.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-outfit">
                <thead className="bg-slate-50 dark:bg-slate-900/80 text-[10px] font-extrabold uppercase text-slate-500 border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="p-3">Payment Date</th>
                    <th className="p-3">Receipt / Txn #</th>
                    <th className="p-3">Mode</th>
                    <th className="p-3">Notes &amp; Particulars</th>
                    <th className="p-3 text-right">Received Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {paymentsList.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/60 transition">
                      <td className="p-3 font-mono text-slate-500">
                        {new Date(p.date || p.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {p.paymentNo || 'RCPT'}
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {p.paymentMode || 'CASH'}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600 dark:text-slate-300">
                        {p.notes || p.particulars || 'Payment settlement toward pending invoices'}
                      </td>
                      <td className="p-3 text-right font-black font-bahi text-sm text-emerald-600 dark:text-emerald-400">
                        ₹{(parseFloat(p.amount) || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LIVE PASSBOOK STATEMENT */}
      {activeTab === 'passbook' && (
        <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="font-extrabold text-sm text-slate-900 dark:text-white font-outfit uppercase">
                Customer Running Passbook Statement
              </h2>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Exact double-entry ledger statement showing every invoice, debit, credit, and running balance.
              </p>
            </div>
            <button
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white font-bold text-xs uppercase transition flex items-center gap-1.5 font-outfit"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Passbook</span>
            </button>
          </div>

          {ledgerEntries.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-outfit">
              No ledger transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-outfit">
                <thead className="bg-slate-50 dark:bg-slate-900/80 text-[10px] font-extrabold uppercase text-slate-500 border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Voucher #</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Narration / Particulars</th>
                    <th className="p-3 text-right">Debit (+) Billed</th>
                    <th className="p-3 text-right">Credit (-) Paid</th>
                    <th className="p-3 text-right">Balance Due (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono">
                  {ledgerEntries.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/60 transition">
                      <td className="p-3 text-slate-500">
                        {new Date(tx.date || tx.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="p-3 font-bold text-slate-800 dark:text-slate-200">
                        {tx.voucherNo}
                      </td>
                      <td className="p-3">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          {tx.voucherType}
                        </span>
                      </td>
                      <td className="p-3 font-sans text-slate-700 dark:text-slate-300 max-w-xs truncate">
                        {tx.narration || '-'}
                      </td>
                      <td className="p-3 text-right font-bahi text-amber-600 dark:text-amber-400 font-bold">
                        {parseFloat(tx.debit) > 0 ? `+₹${parseFloat(tx.debit).toFixed(2)}` : '-'}
                      </td>
                      <td className="p-3 text-right font-bahi text-emerald-600 dark:text-emerald-400 font-bold">
                        {parseFloat(tx.credit) > 0 ? `-₹${parseFloat(tx.credit).toFixed(2)}` : '-'}
                      </td>
                      <td className="p-3 text-right font-black font-bahi text-slate-900 dark:text-white">
                        ₹{Math.abs(parseFloat(tx.runningBalance) || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 5. Trust & Support Footer */}
      <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/20 text-xs font-outfit text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />
          <span>Statement verified by Nawaz Traders Mandi Accounting Desk. For inquiries, call: 9876543210.</span>
        </div>
        <span className="font-mono text-[10px] text-slate-400">Generated on {new Date().toLocaleDateString('en-IN')}</span>
      </div>
    </div>
  );
}
