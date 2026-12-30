'use client';
import { confirmAction } from '@/lib/confirmAction';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { 
  Wheat, 
  Phone, 
  MapPin, 
  ArrowLeft, 
  Receipt, 
  CreditCard, 
  PlusCircle, 
  Landmark, 
  User,
  Camera,
  Copy,
  Edit,
  Upload,
  Share2,
  Eye,
  CheckCircle2,
  ShieldCheck,
  Building2,
  FileText,
  Calendar,
  Sparkles,
  Trash2,
  LoaderCircle
} from 'lucide-react';
import FarmerPaymentModal from '@/components/farmers/FarmerPaymentModal';
import FarmerPurchaseModal from '@/components/farmers/FarmerPurchaseModal';
import PurchasePayModal from '@/components/purchases/PurchasePayModal';
import FarmerFormModal from '@/components/farmers/FarmerFormModal';
import FarmerAdvanceProceedModal from '@/components/farmers/FarmerAdvanceProceedModal';
import ProfileAvatarModal from '@/components/common/ProfileAvatarModal';
import DocumentPreviewModal from '@/components/common/DocumentPreviewModal';
import Loader from '@/components/common/Loader';
import Breadcrumb from '@/components/layout/Breadcrumb';
import { formatCurrency, formatWeight } from '@/lib/utils';
import toast from 'react-hot-toast';

function getPurchaseDateRange(mode, value) {
  if (!value || mode === 'ALL') return null;
  let start;
  let end;

  if (mode === 'DATE') {
    start = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) return null;
    end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  } else if (mode === 'MONTH') {
    const [year, month] = value.split('-').map(Number);
    if (!year || !month || month < 1 || month > 12) return null;
    start = new Date(Date.UTC(year, month - 1, 1));
    end = new Date(Date.UTC(year, month, 1));
  } else if (mode === 'YEAR') {
    const year = Number(value);
    if (!Number.isInteger(year) || year < 1900 || year > 9999) return null;
    start = new Date(Date.UTC(year, 0, 1));
    end = new Date(Date.UTC(year + 1, 0, 1));
  }

  return start && end ? { from: start.toISOString(), to: end.toISOString() } : null;
}

export default function FarmerProfilePage() {
  const params = useParams();
  const id = params?.id;

  const [farmer, setFarmer] = useState(null);
  const [advanceRequests, setAdvanceRequests] = useState([]);
  const [selectedAdvance, setSelectedAdvance] = useState(null);
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [purchaseFilterLoading, setPurchaseFilterLoading] = useState(false);
  const [purchaseTotal, setPurchaseTotal] = useState(0);
  const [purchaseDateMode, setPurchaseDateMode] = useState('ALL');
  const [purchaseDateValue, setPurchaseDateValue] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [paymentView, setPaymentView] = useState('ALL');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState(null);
  const [openingPurchaseId, setOpeningPurchaseId] = useState(null);
  const [payingPurchase, setPayingPurchase] = useState(null);
  const [editingPayment, setEditingPayment] = useState(null);
  const [deletingRecordId, setDeletingRecordId] = useState(null);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Document Lightbox Preview State
  const [previewDocUrl, setPreviewDocUrl] = useState(null);
  const [previewDocTitle, setPreviewDocTitle] = useState('');
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);

  const openDocPreview = (url, title) => {
    setPreviewDocUrl(url);
    setPreviewDocTitle(title);
    setIsPreviewModalOpen(true);
  };

  const fetchProfile = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/parties/${id}`);
      const json = await res.json();
      if (json.success) {
        setFarmer(json.data);
        setPurchaseTotal(json.data?._count?.purchases || 0);
      }

      const resAdv = await fetch(`/api/farmer/advance-requests?partyId=${id}`);
      const jsonAdv = await resAdv.json();
      if (jsonAdv.success) {
        setAdvanceRequests(jsonAdv.data || []);
      }
    } catch (err) {
      console.error('Error fetching farmer profile:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadOlder = async (section) => {
    if (!farmer || loadingMore) return;
    setLoadingMore(true);
    try {
      const existing = farmer[section === 'ledger' ? 'ledgerEntries' : section] || [];
      const query = new URLSearchParams({ section, skip: String(existing.length) });
      if (section === 'purchases') {
        const range = getPurchaseDateRange(purchaseDateMode, purchaseDateValue);
        if (range) {
          query.set('from', range.from);
          query.set('to', range.to);
        }
      }
      const response = await fetch(`/api/parties/${id}?${query.toString()}`);
      const json = await response.json();
      if (!response.ok || !json.success) throw new Error(json.error || 'Could not load older records');
      const key = section === 'ledger' ? 'ledgerEntries' : section;
      setFarmer((current) => current ? { ...current, [key]: [...(current[key] || []), ...json.data.entries] } : current);
      if (section === 'purchases') setPurchaseTotal(json.data.total);
    } catch (error) {
      toast.error(error.message || 'Could not load older records');
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!id || activeTab !== 'purchases') return;
    let cancelled = false;
    const loadFilteredPurchases = async () => {
      setPurchaseFilterLoading(true);
      try {
        const query = new URLSearchParams({ section: 'purchases', skip: '0' });
        const range = getPurchaseDateRange(purchaseDateMode, purchaseDateValue);
        if (range) {
          query.set('from', range.from);
          query.set('to', range.to);
        }
        const response = await fetch(`/api/parties/${id}?${query.toString()}`);
        const json = await response.json();
        if (!response.ok || !json.success) throw new Error(json.error || 'Could not load purchases');
        if (cancelled) return;
        setFarmer((current) => current ? { ...current, purchases: json.data.entries } : current);
        setPurchaseTotal(json.data.total);
      } catch (error) {
        if (!cancelled) toast.error(error.message || 'Could not load purchases');
      } finally {
        if (!cancelled) setPurchaseFilterLoading(false);
      }
    };
    loadFilteredPurchases();
    return () => { cancelled = true; };
  }, [id, activeTab, purchaseDateMode, purchaseDateValue]);

  const deleteRecord = async (type, record) => {
    const label = type === 'purchase' ? 'purchase voucher' : 'payment';
    if (!(await confirmAction({ title: 'Delete record?', description: `Delete this ${label}? This will also update the farmer balance and cashbook.`, confirmLabel: 'Delete record', tone: 'danger' }))) return;
    setDeletingRecordId(record.id);
    try {
      const endpoint = type === 'purchase' ? `/api/purchases/${record.id}` : `/api/payments/${record.id}`;
      const response = await fetch(endpoint, { method: 'DELETE' });
      const json = await response.json();
      if (!response.ok || !json.success) throw new Error(json.error || `Could not delete ${label}`);
      toast.success(json.message || `${label} deleted.`);
      await fetchProfile();
    } catch (error) {
      toast.error(error.message || `Could not delete ${label}`);
    } finally {
      setDeletingRecordId(null);
    }
  };

  const openPurchaseEditor = async (purchase) => {
    setOpeningPurchaseId(purchase.id);
    try {
      const response = await fetch(`/api/purchases/${purchase.id}`);
      const json = await response.json();
      if (!response.ok || !json.success) throw new Error(json.error || 'Could not load purchase details.');
      setEditingPurchase(json.data);
      setIsPurchaseModalOpen(true);
    } catch (error) {
      toast.error(error.message || 'Could not load purchase details.');
    } finally {
      setOpeningPurchaseId(null);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, [id]);

  const handleCopyBankDetails = () => {
    if (!farmer?.accountNo && !farmer?.bankName) {
      toast.error('No bank details available to copy');
      return;
    }
    const text = `Account Holder: ${farmer.name}\nBank Name: ${farmer.bankName || 'N/A'}\nAccount No: ${farmer.accountNo || 'N/A'}\nIFSC Code: ${farmer.ifscCode || 'N/A'}`;
    navigator.clipboard.writeText(text);
    toast.success('Bank details copied to clipboard!');
  };

  const handleShareWhatsApp = () => {
    const balance = farmer.currentBalance ?? farmer.openingBalance;
    const balanceType = farmer.currentBalanceType || farmer.balanceType;
    const balanceStr = `${formatCurrency(balance)} (${balanceType === 'RECEIVABLE' ? 'लेने हैं / Advance' : 'देने हैं / Payable'})`;
    const message = `*NAWAZ TRADERS - FARMER STATEMENT*\n*Farmer Name:* ${farmer.name}\n*Farmer Code:* ${farmer.partyCode}\n*Mobile:* ${farmer.phone || 'N/A'}\n*Village:* ${farmer.address || 'N/A'}\n*Pending Balance:* ${balanceStr}\n\nThank you for doing business with Nawaz Traders!`;
    const cleanPhone = farmer.phone ? farmer.phone.replace(/[^0-9]/g, '') : '';
    const phoneParam = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const url = `https://wa.me/${phoneParam}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  // Multi-grain purchase breakdown summary
  const multiGrainSummary = useMemo(() => {
    if (!farmer?.purchases || farmer.purchases.length === 0) return { grains: [], totalQty: 0, totalAmount: 0 };
    const grainMap = {};
    let totalQty = 0;
    let totalAmount = 0;

    farmer.purchases.forEach((pur) => {
      totalAmount += parseFloat(pur.netAmount || 0);
      (pur.items || []).forEach((item) => {
        const name = item.commodity?.localName || item.commodity?.name || 'Crop';
        const unit = item.unit?.code || 'QTL';
        const qty = parseFloat(item.displayQuantity || 0);
        const amt = parseFloat(item.amount || 0);

        if (!grainMap[name]) {
          grainMap[name] = { name, unit, qty: 0, amount: 0, count: 0 };
        }
        grainMap[name].qty += qty;
        grainMap[name].amount += amt;
        grainMap[name].count += 1;
        totalQty += qty;
      });
    });

    return {
      grains: Object.values(grainMap),
      totalQty,
      totalAmount,
    };
  }, [farmer?.purchases]);

  if (loading) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <Loader text="Loading Farmer Profile..." subtext="Syncing crop purchases and payment ledger" size="lg" />
      </div>
    );
  }

  if (!farmer) {
    return (
      <div className="max-w-7xl mx-auto p-6 text-center">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Farmer Not Found</h2>
        <Link href="/farmers" className="text-emerald-600 dark:text-emerald-400 font-bold text-sm mt-2 inline-block">
          ← Back to Farmer Directory
        </Link>
      </div>
    );
  }

  // Calculate totals
  const totalProcurementValue = farmer.purchases?.reduce((acc, p) => acc + (parseFloat(p.netAmount) || 0), 0) || 0;
  const totalPaymentsGiven = farmer.payments?.reduce((acc, p) => acc + (parseFloat(p.amount) || 0), 0) || 0;
  const advancePayments = (farmer.payments || []).filter((payment) =>
    payment.paymentType === 'ADVANCE_GIVEN' ||
    ['FARMER PURCHASE ADVANCE', 'FARMER KHET ADVANCE'].includes(payment.accountingEntry?.category) ||
    payment.notes?.includes('Farmer Khet Advance Disbursed') ||
    payment.notes?.includes('Advance paid for Crop Purchase')
  );
  const visiblePayments = paymentView === 'ADVANCES' ? advancePayments : farmer.payments || [];
  const visibleAdvanceTotal = advancePayments.reduce((total, payment) => total + (Number(payment.amount) || 0), 0);

  return (
    <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-in fade-in duration-200">
      {/* Breadcrumb Navigation */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <Breadcrumb items={[{ label: 'Farmer Directory', href: '/farmers' }, { label: farmer.name }]} />

        <div className="flex items-center gap-2">
          <button
            onClick={handleShareWhatsApp}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-medium shadow-sm transition"
            title="Share Statement on WhatsApp"
          >
            <Share2 className="w-3.5 h-3.5" /> WhatsApp Share
          </button>

          <span className="text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-lg uppercase">
            {farmer.partyCode}
          </span>
        </div>
      </div>

      {/* Hero Profile Card */}
      <div className="glass-card p-6 sm:p-8 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 shadow-2xl relative overflow-hidden space-y-6">
        {/* Glowing Background Lights */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 relative z-10">
          <div className="flex items-center gap-5">
            {/* Avatar Picture with Camera Click Trigger */}
            <div className="relative group cursor-pointer" onClick={() => setIsAvatarModalOpen(true)}>
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl overflow-hidden border-2 border-amber-500/40 shadow-xl bg-slate-100 dark:bg-slate-900 flex items-center justify-center group-hover:opacity-90 transition">
                {farmer.avatarUrl ? (
                  <img src={farmer.avatarUrl} alt={farmer.name} className="w-full h-full object-cover object-center" />
                ) : (
                  <div className="w-full h-full bg-gradient-to-tr from-amber-500 via-amber-400 to-emerald-500 flex items-center justify-center text-white">
                    <User className="w-10 h-10" aria-label="Farmer profile" />
                  </div>
                )}
              </div>

              <div className="absolute inset-0 bg-slate-950/40 rounded-3xl opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                <Camera className="w-6 h-6 text-white" />
              </div>
              <span className="absolute -bottom-1 -right-1 p-1.5 bg-amber-500 text-slate-950 rounded-xl shadow-md">
                <Camera className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white">
                  {farmer.name}
                </h1>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" /> {farmer.aadhaarDocUrl || farmer.bankDocUrl ? 'Documents on file' : 'Farmer profile'}
                </span>
                <button
                  onClick={() => setIsEditModalOpen(true)}
                  className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 hover:underline font-medium bg-amber-500/10 px-2.5 py-0.5 rounded-lg border border-amber-500/20"
                >
                  <Edit className="w-3 h-3" /> Edit Profile & Docs
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-normal">
                {farmer.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> {farmer.phone}
                  </span>
                )}
                {farmer.address && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-500" /> Village: {farmer.address} {farmer.city ? `, ${farmer.city}` : ''}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" /> Registered: {new Date(farmer.createdAt).toLocaleDateString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Action CTAs */}
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <button
              onClick={() => setIsPurchaseModalOpen(true)}
              className="flex-1 lg:flex-none bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-md transition flex items-center justify-center gap-2 transform hover:-translate-y-0.5"
            >
              <Wheat className="w-4 h-4 text-slate-950" /> Buy Crop
            </button>

            <button
              onClick={() => setIsPaymentModalOpen(true)}
              className="flex-1 lg:flex-none bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-md transition flex items-center justify-center gap-2 transform hover:-translate-y-0.5"
            >
              <PlusCircle className="w-4 h-4 text-amber-300" /> Give Payment / Advance
            </button>
          </div>
        </div>

        {/* 4-Card Financial Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200/60 dark:border-slate-800/60">
          <div className="p-4 bg-slate-50/80 dark:bg-slate-950/60 rounded-2xl border border-slate-200/50 dark:border-slate-800/50 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-slate-400">Total Crop Purchased Value</span>
              <Wheat className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-lg font-semibold text-slate-900 dark:text-white">{formatCurrency(totalProcurementValue)}</div>
            <span className="text-[10px] text-slate-400">{farmer.purchases?.length || 0} Purchase Vouchers</span>
          </div>

          <div className="p-4 bg-slate-50/80 dark:bg-slate-950/60 rounded-2xl border border-slate-200/50 dark:border-slate-800/50 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-slate-400">Total Payments Released</span>
              <CreditCard className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400">{formatCurrency(totalPaymentsGiven)}</div>
            <span className="text-[10px] text-slate-400">{farmer.payments?.length || 0} Payment Receipts</span>
          </div>

          <div className="p-4 bg-slate-50/80 dark:bg-slate-950/60 rounded-2xl border border-slate-200/50 dark:border-slate-800/50 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-slate-400">Net Outstanding Balance</span>
              <Receipt className="w-4 h-4 text-rose-500" />
            </div>
            <div className={`text-lg font-semibold ${
              (farmer.currentBalanceType || farmer.balanceType) === 'RECEIVABLE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}>
              {formatCurrency(farmer.currentBalance ?? farmer.openingBalance)}
            </div>
            <span className="text-[10px] text-slate-400 font-normal">
              {(farmer.currentBalanceType || farmer.balanceType) === 'RECEIVABLE' ? 'Receivable from Farmer (लेने हैं)' : 'Payable to Farmer (देने हैं)'}
            </span>
          </div>

          <div className="p-4 bg-slate-50/80 dark:bg-slate-950/60 rounded-2xl border border-slate-200/50 dark:border-slate-800/50 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-slate-400">Bank Account & IFSC</span>
              <Landmark className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {farmer.bankName || 'Bank Details N/A'}
            </div>
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[10px] text-slate-400 font-mono">A/C: {farmer.accountNo || 'N/A'}</span>
              <button onClick={handleCopyBankDetails} className="text-[10px] text-emerald-600 dark:text-emerald-400 hover:underline font-medium flex items-center gap-1">
                <Copy className="w-2.5 h-2.5" /> Copy
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="border-b border-slate-200/60 dark:border-slate-800/60 flex gap-2 overflow-x-auto pb-0.5">
        {[
          { id: 'overview', label: 'Overview & Documents', icon: User },
          { id: 'purchases', label: 'Crop Procurement Logs', icon: Wheat },
          { id: 'ledger', label: 'Farmer Khaata Ledger', icon: Receipt },
          { id: 'payments', label: 'Payment Vouchers', icon: CreditCard },
          { id: 'advances', label: `Khet Advance Requests (${advanceRequests.length})`, icon: Landmark },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 font-semibold text-xs rounded-t-2xl transition border-b-2 whitespace-nowrap ${
                isActive
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400 bg-white dark:bg-slate-900 shadow-sm'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/50'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-amber-500' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & DOCUMENT VAULT */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="glass-card p-5 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 shadow-lg space-y-4">
            <div className="border-b border-slate-200/60 dark:border-slate-800/60 pb-2 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                <User className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Personal & Village Info
              </h3>
              <button
                onClick={() => setIsEditModalOpen(true)}
                className="text-xs text-emerald-600 dark:text-emerald-400 font-medium hover:underline flex items-center gap-1"
              >
                <Upload className="w-3 h-3" /> Upload / Edit Docs
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block font-normal">Farmer Code</span>
                <span className="font-semibold text-slate-900 dark:text-white">{farmer.partyCode}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block font-normal">Farmer Full Name</span>
                <span className="font-semibold text-slate-900 dark:text-white">{farmer.name}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block font-normal">Primary Mobile</span>
                <span className="font-semibold text-slate-900 dark:text-white">{farmer.phone || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block font-normal">Alt Mobile</span>
                <span className="font-semibold text-slate-900 dark:text-white">{farmer.alternatePhone || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block font-normal">Village</span>
                <span className="font-semibold text-slate-900 dark:text-white">{farmer.address || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block font-normal">Tehsil / District</span>
                <span className="font-semibold text-slate-900 dark:text-white">{farmer.city || 'N/A'}, {farmer.state || 'MP'}</span>
              </div>
            </div>
          </div>

          <div className="glass-card p-5 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 shadow-lg space-y-4">
            <div className="border-b border-slate-200/60 dark:border-slate-800/60 pb-2 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                <Landmark className="w-4 h-4 text-amber-500" /> Bank Account & Copy Details
              </h3>
              <button
                onClick={handleCopyBankDetails}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-[11px] rounded-xl shadow-sm transition flex items-center gap-1"
              >
                <Copy className="w-3 h-3" /> Copy Bank Details
              </button>
            </div>

            <div className="p-3.5 bg-slate-50/80 dark:bg-slate-950/60 rounded-2xl border border-slate-200/50 dark:border-slate-800/50 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 uppercase text-[10px]">Bank Account Info</span>
                <button onClick={handleCopyBankDetails} className="text-[10px] text-amber-500 hover:underline flex items-center gap-0.5">
                  <Copy className="w-2.5 h-2.5" /> 1-Click Copy
                </button>
              </div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {farmer.bankName || 'Bank Name Not Specified'} {farmer.accountNo ? `• A/C: ${farmer.accountNo}` : ''}
              </div>
              {farmer.ifscCode && <div className="text-slate-500 text-[11px] font-mono">IFSC Code: {farmer.ifscCode}</div>}
              {farmer.bankDocUrl && (
                <div className="pt-1">
                  <button
                    onClick={() => openDocPreview(farmer.bankDocUrl, `${farmer.name} — Bank Passbook`)}
                    className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold hover:underline text-xs"
                  >
                    <Eye className="w-3.5 h-3.5" /> View Passbook Photo (In-App) ↗
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Document Vault Cards */}
          <div className="glass-card p-5 rounded-3xl border border-slate-200/60 dark:border-slate-800/60 shadow-lg space-y-4 md:col-span-2">
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm border-b border-slate-200/60 dark:border-slate-800/60 pb-2 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-500" /> KYC Document Vault
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              {/* Aadhaar Card */}
              <div className="bg-slate-50/80 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200/50 dark:border-slate-800/50 flex flex-col justify-between space-y-2">
                <div>
                  <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-slate-400 block">Aadhaar Card No</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-sm font-mono">{farmer.aadhaarNo || 'N/A'}</span>
                </div>
                {farmer.aadhaarDocUrl ? (
                  <button
                    onClick={() => openDocPreview(farmer.aadhaarDocUrl, `${farmer.name} — Aadhaar Card`)}
                    className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-semibold hover:underline pt-2 border-t border-slate-200/60 dark:border-slate-800/60"
                  >
                    <Eye className="w-3.5 h-3.5" /> View Aadhaar Scan (In-App) ↗
                  </button>
                ) : (
                  <button onClick={() => setIsEditModalOpen(true)} className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium underline pt-2 border-t border-slate-200/60 dark:border-slate-800/60 text-left">
                    + Upload Aadhaar Document
                  </button>
                )}
              </div>

              {/* Passbook Scan */}
              <div className="bg-slate-50/80 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200/50 dark:border-slate-800/50 flex flex-col justify-between space-y-2">
                <div>
                  <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-slate-400 block">Bank Passbook / Cheque</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-xs">{farmer.accountNo ? `A/C: ${farmer.accountNo}` : 'Passbook Doc'}</span>
                </div>
                {farmer.bankDocUrl ? (
                  <button
                    onClick={() => openDocPreview(farmer.bankDocUrl, `${farmer.name} — Bank Passbook`)}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold hover:underline pt-2 border-t border-slate-200/60 dark:border-slate-800/60"
                  >
                    <Eye className="w-3.5 h-3.5" /> View Passbook (In-App) ↗
                  </button>
                ) : (
                  <button onClick={() => setIsEditModalOpen(true)} className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium underline pt-2 border-t border-slate-200/60 dark:border-slate-800/60 text-left">
                    + Upload Passbook
                  </button>
                )}
              </div>

              {/* Khatauni Land Record */}
              <div className="bg-slate-50/80 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200/50 dark:border-slate-800/50 flex flex-col justify-between space-y-2">
                <div>
                  <span className="text-[10px] font-medium uppercase text-slate-500 dark:text-slate-400 block">Khatauni Land Record</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-xs">Land Ownership Document</span>
                </div>
                {farmer.khatauniDocUrl ? (
                  <button
                    onClick={() => openDocPreview(farmer.khatauniDocUrl, `${farmer.name} — Khatauni Land Record`)}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold hover:underline pt-2 border-t border-slate-200/60 dark:border-slate-800/60"
                  >
                    <Eye className="w-3.5 h-3.5" /> View Khatauni (In-App) ↗
                  </button>
                ) : (
                  <button onClick={() => setIsEditModalOpen(true)} className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium underline pt-2 border-t border-slate-200/60 dark:border-slate-800/60 text-left">
                    + Upload Khatauni Copy
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CROP PROCUREMENT & PURCHASES */}
      {activeTab === 'purchases' && (
        <div className="glass-card rounded-3xl border border-slate-200/60 dark:border-slate-800/60 shadow-xl overflow-hidden space-y-0">
          <div className="p-4 border-b border-slate-200/60 dark:border-slate-800/60 bg-emerald-500/10 flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Wheat className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Crop Procurement Logs
            </h3>
            <button
              onClick={() => {
                setEditingPurchase(null);
                setIsPurchaseModalOpen(true);
              }}
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-xl text-xs transition shadow-sm"
            >
              + Record New Purchase
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200/60 bg-slate-50/60 px-4 py-3 dark:border-slate-800/60 dark:bg-slate-950/30">
            <label htmlFor="purchase-date-filter" className="text-xs font-semibold text-slate-600 dark:text-slate-300">Filter purchases by</label>
            <select
              id="purchase-date-filter"
              value={purchaseDateMode}
              onChange={(event) => {
                setPurchaseDateMode(event.target.value);
                setPurchaseDateValue('');
              }}
              className="app-select w-auto min-w-36 py-2 text-xs"
            >
              <option value="ALL">All dates</option>
              <option value="DATE">Specific date</option>
              <option value="MONTH">Month</option>
              <option value="YEAR">Year</option>
            </select>
            {purchaseDateMode !== 'ALL' && (
              <input
                aria-label={`Choose purchase ${purchaseDateMode.toLowerCase()}`}
                type={purchaseDateMode === 'DATE' ? 'date' : purchaseDateMode === 'MONTH' ? 'month' : 'number'}
                min={purchaseDateMode === 'YEAR' ? '1900' : undefined}
                max={purchaseDateMode === 'YEAR' ? String(new Date().getFullYear()) : undefined}
                step={purchaseDateMode === 'YEAR' ? '1' : undefined}
                placeholder={purchaseDateMode === 'YEAR' ? 'Year' : undefined}
                value={purchaseDateValue}
                onChange={(event) => setPurchaseDateValue(event.target.value)}
                className="app-input w-auto min-w-36 py-2 text-xs"
              />
            )}
            {purchaseDateValue && (
              <button
                type="button"
                onClick={() => { setPurchaseDateMode('ALL'); setPurchaseDateValue(''); }}
                className="rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                Clear filter
              </button>
            )}
          </div>

          {/* Multi-Grain Purchases Breakdown Strip */}
          {multiGrainSummary.grains.length > 0 && (
            <div className="p-4 bg-amber-500/5 dark:bg-amber-500/10 border-b border-amber-500/20 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-extrabold text-xs uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <Wheat className="w-4 h-4 text-amber-500" /> Grains Purchased Summary ({multiGrainSummary.grains.length} Grains)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Total grain quantities and net values purchased from this farmer
                  </p>
                </div>
                <div className="flex items-center gap-2 bg-white dark:bg-slate-900 px-3.5 py-1.5 rounded-xl border border-amber-500/30 shadow-2xs">
                  <span className="text-xs text-slate-500 font-medium">Grand Total Purchases:</span>
                  <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">
                    {formatCurrency(multiGrainSummary.totalAmount)}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">({multiGrainSummary.totalQty.toFixed(2)} QTL)</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 pt-1">
                {multiGrainSummary.grains.map((g) => (
                  <div key={g.name} className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-900 dark:text-white">{g.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono">{g.count} bills</span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-slate-600 dark:text-slate-300 font-mono">{g.qty.toFixed(2)} {g.unit}</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">{formatCurrency(g.amount)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {purchaseFilterLoading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <LoaderCircle className="h-4 w-4 animate-spin" /> Loading purchases…
            </div>
          ) : !farmer.purchases || farmer.purchases.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs font-normal">
              {purchaseDateMode === 'ALL' || !purchaseDateValue
                ? 'No grain purchases recorded for this farmer yet. Click “+ Record New Purchase” to buy crop.'
                : 'No purchases found for the selected period.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 font-semibold uppercase border-b border-slate-200/60 dark:border-slate-800/60">
                  <tr>
                    <th className="p-3">Voucher No</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Crop / Grain</th>
                    <th className="p-3">Quantity & Rate</th>
                    <th className="p-3 text-right">Bill Total (₹)</th>
                    <th className="p-3 text-right">Advance Paid (₹)</th>
                    <th className="p-3 text-right">Due Balance (₹)</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 font-medium">
                  {farmer.purchases.map((pur) => {
                    const items = pur.items && pur.items.length > 0 ? pur.items : [];

                    return (
                      <tr key={pur.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                        <td className="p-3 font-mono font-semibold text-slate-900 dark:text-white">
                          <Link href={`/purchases/${pur.id}`} className="hover:text-emerald-600 dark:hover:text-emerald-400 transition">
                            {pur.purchaseNo} ↗
                          </Link>
                          {pur.parchiUrl && (
                            <button
                              onClick={() => openDocPreview(pur.parchiUrl, `Purchase Parchi — ${pur.purchaseNo}`)}
                              className="block text-[10px] text-amber-500 font-medium hover:underline mt-0.5"
                            >
                              View Parchi Scan
                            </button>
                          )}
                        </td>
                        <td className="p-3 text-slate-600 dark:text-slate-400">{new Date(pur.date).toLocaleDateString('en-IN')}</td>
                        <td className="p-3 font-semibold text-emerald-600 dark:text-emerald-400">
                          {items.length > 0 ? (
                            items.map((it, idx) => (
                              <div key={idx} className="leading-tight py-0.5">
                                {it.commodity?.localName || it.commodity?.name || 'Crop'}
                              </div>
                            ))
                          ) : (
                            'Crop'
                          )}
                        </td>
                        <td className="p-3 font-semibold text-slate-900 dark:text-white">
                          {items.length > 0 ? (
                            items.map((it, idx) => (
                              <div key={idx} className="leading-tight py-0.5">
                                <span>{it.displayQuantity || '-'} {it.unit?.code || 'QTL'}</span>
                                {it.ratePerUnit && <span className="text-[10px] text-slate-500 font-normal ml-1">@ ₹{it.ratePerUnit}</span>}
                              </div>
                            ))
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="p-3 text-right font-semibold text-slate-900 dark:text-white font-mono">
                          {formatCurrency(pur.netAmount)}
                        </td>
                        <td className="p-3 text-right text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
                          {formatCurrency(pur.paidAmount)}
                        </td>
                        <td className="p-3 text-right font-semibold text-amber-500 font-mono">
                          {formatCurrency(pur.dueAmount)}
                        </td>
                        <td className="p-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              pur.paymentStatus === 'PAID'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                : pur.paymentStatus === 'PARTIAL'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                            }`}
                          >
                            {pur.paymentStatus}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {pur.paymentStatus !== 'PAID' && parseFloat(pur.dueAmount || 0) > 0 && (
                              <button
                                onClick={() => setPayingPurchase(pur)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition shadow-2xs"
                                title="Pay Due & Mark Paid"
                              >
                                Pay / Mark Paid
                              </button>
                            )}
                            <button
                              onClick={() => {
                                openPurchaseEditor(pur);
                              }}
                              disabled={openingPurchaseId === pur.id}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/20 text-[10px] font-bold inline-flex items-center gap-1 transition disabled:opacity-50"
                              title="Edit Purchase Voucher"
                            >
                              {openingPurchaseId === pur.id ? <LoaderCircle className="w-3 h-3 animate-spin" /> : <Edit className="w-3 h-3" />} Edit
                            </button>
                            <button
                              onClick={() => deleteRecord('purchase', pur)}
                              disabled={deletingRecordId === pur.id}
                              className="px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                              title="Delete Purchase Voucher"
                            >
                              {deletingRecordId === pur.id ? <LoaderCircle className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {purchaseTotal > (farmer.purchases?.length || 0) && (
            <div className="p-3 text-center border-t border-slate-200/60 dark:border-slate-800/60">
              <button disabled={loadingMore} onClick={() => loadOlder('purchases')} className="text-xs font-semibold text-emerald-600 disabled:opacity-50">
                {loadingMore ? <span className="inline-flex items-center gap-1"><LoaderCircle className="w-3 h-3 animate-spin" /> Loading…</span> : 'Load older purchases'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FARMER KHAATA & LEDGER */}
      {activeTab === 'ledger' && (
        <div className="glass-card rounded-3xl border border-slate-200/60 dark:border-slate-800/60 shadow-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200/60 dark:border-slate-800/60 bg-slate-100/80 dark:bg-slate-900/60 flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm">Farmer Account Ledger</h3>
          </div>
          {!farmer.ledgerEntries || farmer.ledgerEntries.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs font-normal">No ledger entries logged yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 font-semibold uppercase border-b border-slate-200/60 dark:border-slate-800/60">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Voucher No</th>
                    <th className="p-3">Voucher Type</th>
                    <th className="p-3">Narration</th>
                    <th className="p-3 text-right text-emerald-600 dark:text-emerald-400">Paid / Advance (₹)</th>
                    <th className="p-3 text-right text-rose-600 dark:text-rose-400">Crop Total (₹)</th>
                    <th className="p-3 text-right">Running Balance (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 font-medium">
                  {farmer.ledgerEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                      <td className="p-3 text-slate-600 dark:text-slate-400">
                        {new Date(entry.date).toLocaleDateString('en-IN')}
                      </td>
                      <td className="p-3 font-semibold text-slate-900 dark:text-white">{entry.voucherNo}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 uppercase">
                          {entry.voucherType}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600 dark:text-slate-400">{entry.narration || '-'}</td>
                      <td className="p-3 text-right font-semibold text-emerald-600 dark:text-emerald-400 font-mono">
                        {parseFloat(entry.debit) > 0 ? formatCurrency(entry.debit) : '-'}
                      </td>
                      <td className="p-3 text-right font-semibold text-rose-600 dark:text-rose-400 font-mono">
                        {parseFloat(entry.credit) > 0 ? formatCurrency(entry.credit) : '-'}
                      </td>
                      <td className="p-3 text-right font-semibold text-slate-900 dark:text-white font-mono">
                        {formatCurrency(entry.runningBalance)}
                        <span className="text-[10px] ml-1 font-normal opacity-80">
                          ({entry.balanceType === 'RECEIVABLE' ? 'Advance' : 'Payable'})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(farmer._count?.ledgerEntries || 0) > (farmer.ledgerEntries?.length || 0) && (
            <div className="p-3 text-center border-t border-slate-200/60 dark:border-slate-800/60">
              <button disabled={loadingMore} onClick={() => loadOlder('ledger')} className="text-xs font-semibold text-emerald-600 disabled:opacity-50">
                {loadingMore ? <span className="inline-flex items-center gap-1"><LoaderCircle className="w-3 h-3 animate-spin" /> Loading…</span> : 'Load older ledger entries'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PAYMENT VOUCHERS */}
      {activeTab === 'payments' && (
        <div className="glass-card rounded-3xl border border-slate-200/60 dark:border-slate-800/60 shadow-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200/60 dark:border-slate-800/60 bg-slate-100/80 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm">Payment Vouchers & Advances</h3>
            <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-950">
              <button onClick={() => setPaymentView('ALL')} className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold ${paymentView === 'ALL' ? 'bg-slate-900 text-white dark:bg-slate-700' : 'text-slate-500'}`}>All payments</button>
              <button onClick={() => setPaymentView('ADVANCES')} className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold ${paymentView === 'ADVANCES' ? 'bg-emerald-700 text-white' : 'text-slate-500'}`}>Advances</button>
            </div>
          </div>
          {paymentView === 'ADVANCES' && advancePayments.length > 0 && (
            <div className="flex items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/25">
              <span className="text-emerald-800 dark:text-emerald-200">Advance transactions loaded: <strong>{advancePayments.length}</strong></span>
              <span className="font-bold font-mono text-emerald-800 dark:text-emerald-200">{formatCurrency(visibleAdvanceTotal)}</span>
            </div>
          )}
          {visiblePayments.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs font-normal">{paymentView === 'ADVANCES' ? 'No advance payments in the loaded records.' : 'No payment vouchers issued yet.'}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 font-semibold uppercase border-b border-slate-200/60 dark:border-slate-800/60">
                  <tr>
                    <th className="p-3">Payment No</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Mode</th>
                    <th className="p-3">Account</th>
                    <th className="p-3 text-right">Amount</th>
                    <th className="p-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 font-medium">
                  {visiblePayments.map((pmt) => {
                    const sourceManaged = ['FARMER PURCHASE ADVANCE', 'FARMER PURCHASE PAYMENT', 'FARMER KHET ADVANCE'].includes(pmt.accountingEntry?.category) || pmt.notes?.includes('Purchase') || pmt.notes?.includes('Farmer Khet Advance Disbursed');
                    return <tr key={pmt.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                      <td className="p-3 font-semibold text-slate-900 dark:text-white">{pmt.paymentNo}</td>
                      <td className="p-3 text-slate-600 dark:text-slate-400">{new Date(pmt.date).toLocaleDateString('en-IN')}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                          {pmt.accountingEntry?.category?.replaceAll('_', ' ') || pmt.paymentType.replaceAll('_', ' ')}
                        </span>
                        {(pmt.referenceNo || pmt.notes) && <div className="mt-1 max-w-56 truncate text-[10px] text-slate-500" title={pmt.notes || pmt.referenceNo}>{pmt.referenceNo ? `Ref: ${pmt.referenceNo}` : pmt.notes}</div>}
                      </td>
                      <td className="p-3 text-slate-700 dark:text-slate-300">{pmt.paymentMode}</td>
                      <td className="p-3 text-slate-600 dark:text-slate-400">{pmt.accountName}</td>
                      <td className="p-3 text-right font-semibold text-slate-900 dark:text-white">{formatCurrency(pmt.amount)}</td>
                      <td className="p-3 text-center">
                        <div className="flex justify-center gap-1">
                          <button onClick={() => setEditingPayment(pmt)} disabled={sourceManaged} title={sourceManaged ? 'Edit this amount or date on its purchase or advance record.' : 'Edit payment'} className="px-2 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-semibold inline-flex items-center gap-1 disabled:opacity-40">
                            <Edit className="w-3 h-3" /> Edit
                          </button>
                          <button onClick={() => deleteRecord('payment', pmt)} disabled={sourceManaged || deletingRecordId === pmt.id} title={sourceManaged ? 'Delete this from its purchase or advance record.' : 'Delete payment'} className="px-2 py-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-semibold inline-flex items-center gap-1 disabled:opacity-50">
                            {deletingRecordId === pmt.id ? <LoaderCircle className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />} Delete
                          </button>
                        </div>
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
          )}
          {(farmer._count?.payments || 0) > (farmer.payments?.length || 0) && (
            <div className="p-3 text-center border-t border-slate-200/60 dark:border-slate-800/60">
              <button disabled={loadingMore} onClick={() => loadOlder('payments')} className="text-xs font-semibold text-emerald-600 disabled:opacity-50">
                {loadingMore ? <span className="inline-flex items-center gap-1"><LoaderCircle className="w-3 h-3 animate-spin" /> Loading…</span> : 'Load older payments'}
              </button>
            </div>
          )}
        </div>
      )}
      {activeTab === 'advances' && (
        <div className="glass-card rounded-3xl border border-slate-200/60 dark:border-slate-800/60 shadow-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200/60 dark:border-slate-800/60 bg-emerald-500/10 flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Landmark className="w-4 h-4 text-emerald-500" /> Khet Advance Requests & Disbursement Status
            </h3>
          </div>
          {advanceRequests.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs font-normal">
              No advance requests logged by this farmer yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-300 font-semibold uppercase border-b border-slate-200/60 dark:border-slate-800/60">
                  <tr>
                    <th className="p-3">Request No</th>
                    <th className="p-3">Request Date</th>
                    <th className="p-3">Crop / Reason</th>
                    <th className="p-3 text-right">Requested Amount</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3">Disbursed Mode</th>
                    <th className="p-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 font-medium">
                  {advanceRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                      <td className="p-3 font-mono font-semibold text-slate-900 dark:text-white">{req.requestNo}</td>
                      <td className="p-3 text-slate-600 dark:text-slate-400">{new Date(req.createdAt).toLocaleDateString('en-IN')}</td>
                      <td className="p-3 text-slate-700 dark:text-slate-300 font-semibold">{req.reason}</td>
                      <td className="p-3 text-right font-extrabold text-amber-500 font-bahi">{formatCurrency(req.amount)}</td>
                      <td className="p-3 text-center">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase border ${
                            req.status === 'APPROVED'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                              : req.status === 'REJECTED'
                              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {req.status === 'APPROVED' ? '✓ Approved' : req.status === 'REJECTED' ? '✕ Rejected' : '⏳ Pending'}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600 dark:text-slate-400 font-semibold uppercase">{req.disbursedMode || 'CASH'}</td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => {
                            setSelectedAdvance(req);
                            setIsAdvanceModalOpen(true);
                          }}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold shadow-sm transition ${
                            req.status === 'PENDING'
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                          }`}
                        >
                          {req.status === 'PENDING' ? 'Proceed Request ➔' : 'View Record Details'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <FarmerPaymentModal
        isOpen={isPaymentModalOpen || Boolean(editingPayment)}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setEditingPayment(null);
        }}
        farmerId={farmer.id}
        farmerName={farmer.name}
        initialPayment={editingPayment}
        onSuccess={() => fetchProfile()}
      />

      <FarmerPurchaseModal
        isOpen={isPurchaseModalOpen}
        onClose={() => {
          setIsPurchaseModalOpen(false);
          setEditingPurchase(null);
        }}
        defaultFarmer={farmer}
        initialData={editingPurchase}
        onSuccess={() => fetchProfile()}
      />

      <PurchasePayModal
        isOpen={Boolean(payingPurchase)}
        onClose={() => setPayingPurchase(null)}
        purchase={payingPurchase}
        farmerName={farmer.name}
        onSuccess={() => fetchProfile()}
      />

      <FarmerAdvanceProceedModal
        request={selectedAdvance}
        isOpen={isAdvanceModalOpen}
        onClose={() => {
          setIsAdvanceModalOpen(false);
          setSelectedAdvance(null);
        }}
        onSuccess={() => fetchProfile()}
      />

      <ProfileAvatarModal
        isOpen={isAvatarModalOpen}
        onClose={() => setIsAvatarModalOpen(false)}
        currentAvatar={farmer.avatarUrl}
        entityName={farmer.name}
        apiEndpoint={`/api/parties/${farmer.id}/avatar`}
        onSuccess={() => fetchProfile()}
      />

      <FarmerFormModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        initialData={farmer}
        onSuccess={() => fetchProfile()}
      />

      <DocumentPreviewModal
        isOpen={isPreviewModalOpen}
        onClose={() => setIsPreviewModalOpen(false)}
        docUrl={previewDocUrl}
        title={previewDocTitle}
      />
    </main>
  );
}
