'use client';
import { confirmAction } from '@/lib/confirmAction';

import { useState, useEffect } from 'react';
import { X, Wheat, Calendar, Calculator, Scale, Plus, Check, Truck, CreditCard, DollarSign, Upload, FileText, Image as ImageIcon, LoaderCircle, Search, UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import FarmerFormModal from '@/components/farmers/FarmerFormModal';

export default function FarmerPurchaseModal({ isOpen, onClose, defaultFarmer = null, initialData = null, onSuccess }) {
  const isEditMode = Boolean(initialData?.id);
  const [farmers, setFarmers] = useState([]);
  const [commodities, setCommodities] = useState([]);
  const [units, setUnits] = useState([]);
  const [godowns, setGodowns] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingParchi, setUploadingParchi] = useState(false);
  const [farmerSearch, setFarmerSearch] = useState('');
  const [showAddFarmerForm, setShowAddFarmerForm] = useState(false);

  // New Crop Form Inline Modal State
  const [showAddCropForm, setShowAddCropForm] = useState(false);
  const [newCrop, setNewCrop] = useState({ name: '', localName: '', category: 'Grains' });
  const [addingCrop, setAddingCrop] = useState(false);

  // Palledari Mode State
  const [palledariMode, setPalledariMode] = useState('PER_BAG'); // PER_BAG, PER_QTL, FIXED
  const [bagCount, setBagCount] = useState('');
  const [palledariRate, setPalledariRate] = useState('');

  const [formData, setFormData] = useState({
    partyId: '',
    commodityId: '',
    unitId: '',
    godownId: '',
    quantity: '',
    rate: '',
    labourCharges: '0',
    labourPaidBy: 'FARMER', // 'FARMER' (deduct from farmer) or 'BUYER' (borne by buyer)
    gstAmount: '0',
    otherExpenses: '0',
    totalDeductions: '0',
    advancePaid: '0',
    paymentMode: 'CASH',
    accountId: '',
    promisedDate: '',
    date: new Date().toISOString().split('T')[0],
    notes: '',
    parchiUrl: '',
  });

  const handleParchiUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const data = new FormData();
    data.append('file', file);

    setUploadingParchi(true);
    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: data,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed');

      setFormData((prev) => ({ ...prev, parchiUrl: json.url }));
      toast.success('Purchase slip uploaded successfully!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploadingParchi(false);
    }
  };

  const loadInitialData = async () => {
    setLoadingData(true);
    try {
      const [partiesRes, cmdRes, gdnRes, accountsRes] = await Promise.all([
        fetch('/api/parties?role=FARMER').then((res) => res.json()),
        fetch('/api/commodities').then((res) => res.json()),
        fetch('/api/godowns').then((res) => res.json()),
        fetch('/api/accounting/accounts').then((res) => res.json()),
      ]);

      if (partiesRes.success) setFarmers(partiesRes.data || []);
      if (cmdRes.success) {
        setCommodities(cmdRes.data.commodities || []);
        setUnits(cmdRes.data.units || []);
      }
      if (gdnRes.success) setGodowns(gdnRes.data || []);
      const activeAccounts = accountsRes.success ? accountsRes.data || [] : [];
      setAccounts(activeAccounts);
      const defaultAccountId = activeAccounts.find((account) => account.accountType === 'CASH')?.id || activeAccounts[0]?.id || '';

      if (initialData?.id) {
        const item = initialData.items?.[0];
        const labour = parseFloat(initialData.labourCharges || 0);
        const totDed = parseFloat(initialData.totalDeductions || 0);
        const inferredLabourPaidBy = labour > 0 && totDed >= labour ? 'FARMER' : (labour > 0 ? 'BUYER' : 'FARMER');
        const baseDed = inferredLabourPaidBy === 'FARMER' ? Math.max(0, totDed - labour) : totDed;

        setPalledariMode('FIXED');
        setBagCount('');
        setPalledariRate(labour > 0 ? String(labour) : '');

        setFormData({
          partyId: initialData.partyId || defaultFarmer?.id || partiesRes.data?.[0]?.id || '',
          commodityId: item?.commodityId || item?.commodity?.id || cmdRes.data?.commodities?.[0]?.id || '',
          unitId: item?.unitId || item?.unit?.id || cmdRes.data?.units?.find((u) => u.code === 'QTL')?.id || '',
          godownId: initialData.godownId || initialData.godown?.id || gdnRes.data?.[0]?.id || '',
          quantity: item?.displayQuantity ? String(item.displayQuantity) : '',
          rate: item?.ratePerUnit ? String(item.ratePerUnit) : '',
          labourCharges: String(labour),
          labourPaidBy: inferredLabourPaidBy,
          gstAmount: String(initialData.gstAmount || 0),
          otherExpenses: String(initialData.otherExpenses || 0),
          totalDeductions: String(baseDed),
          advancePaid: String(initialData.paidAmount || 0),
          paymentMode: 'CASH',
          accountId: defaultAccountId,
          promisedDate: initialData.promisedDate ? new Date(initialData.promisedDate).toISOString().split('T')[0] : '',
          date: initialData.date ? new Date(initialData.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
          notes: initialData.notes || '',
          parchiUrl: initialData.parchiUrl || '',
        });
      } else {
        setPalledariMode('PER_BAG');
        setBagCount('');
        setPalledariRate('');

        setFormData({
          partyId: defaultFarmer?.id || partiesRes.data?.[0]?.id || '',
          commodityId: cmdRes.data?.commodities?.[0]?.id || '',
          unitId: cmdRes.data?.units?.find((u) => u.code === 'QTL')?.id || cmdRes.data?.units?.[0]?.id || '',
          godownId: gdnRes.data?.[0]?.id || '',
          quantity: '',
          rate: '',
          labourCharges: '0',
          labourPaidBy: 'FARMER',
          gstAmount: '0',
          otherExpenses: '0',
          totalDeductions: '0',
          advancePaid: '0',
          paymentMode: 'CASH',
          accountId: defaultAccountId,
          promisedDate: '',
          date: new Date().toISOString().split('T')[0],
          notes: '',
          parchiUrl: '',
        });
      }
    } catch (err) {
      console.error('Error loading dropdowns:', err);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadInitialData();
    }
  }, [isOpen, defaultFarmer, initialData]);

  // Recalculate Palledari / Labour Charges whenever bags, Palledari rate, or mode changes
  useEffect(() => {
    const bags = parseFloat(bagCount) || 0;
    const pRate = parseFloat(palledariRate) || 0;
    const qty = parseFloat(formData.quantity) || 0;

    let computedLabour = 0;
    if (palledariMode === 'PER_BAG') {
      computedLabour = bags * pRate;
    } else if (palledariMode === 'PER_QTL') {
      computedLabour = qty * pRate;
    } else if (palledariMode === 'FIXED') {
      computedLabour = pRate;
    }

    setFormData((prev) => ({
      ...prev,
      labourCharges: computedLabour.toString(),
    }));
  }, [bagCount, palledariRate, palledariMode, formData.quantity]);

  if (!isOpen) return null;

  // Inline dynamic crop registration handler
  const handleAddNewCrop = async () => {
    if (!newCrop.name) {
      toast.error('Please enter crop name!');
      return;
    }
    setAddingCrop(true);
    try {
      const res = await fetch('/api/commodities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newCrop),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to add crop');

      toast.success(`New Crop "${json.data?.name || newCrop.name}" Added!`);
      setCommodities((prev) => [json.data, ...prev]);
      setFormData((prev) => ({ ...prev, commodityId: json.data.id }));
      setShowAddCropForm(false);
      setNewCrop({ name: '', localName: '', category: 'Grains' });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAddingCrop(false);
    }
  };

  // Calculations
  const qty = parseFloat(formData.quantity) || 0;
  const rate = parseFloat(formData.rate) || 0;
  const grossCropValue = qty * rate;

  const labour = parseFloat(formData.labourCharges) || 0;
  const isLabourDeductedFromFarmer = formData.labourPaidBy === 'FARMER';
  const labourDeduction = isLabourDeductedFromFarmer ? labour : 0;

  const gst = parseFloat(formData.gstAmount) || 0;
  const other = parseFloat(formData.otherExpenses) || 0;
  const deductions = parseFloat(formData.totalDeductions) || 0;

  const totalDeductions = deductions + labourDeduction;
  // Net Payable to Farmer = Gross Crop Value - Deductions (Moisture, Bag, Farmer Palledari)
  const netAmount = Math.max(0, grossCropValue - totalDeductions);

  const advance = parseFloat(formData.advancePaid) || 0;
  const priorPaid = parseFloat(initialData?.paidAmount || 0);
  const dueAmount = Math.max(0, netAmount - advance);

  const selectedUnit = units.find((u) => u.id === formData.unitId)?.code || 'QTL';
  const filteredFarmers = farmers.filter((farmer) => {
    const query = farmerSearch.trim().toLowerCase();
    return !query || [farmer.name, farmer.partyCode, farmer.phone].some((value) => String(value || '').toLowerCase().includes(query));
  });
  const displayedFarmers = filteredFarmers.some((farmer) => farmer.id === formData.partyId)
    ? filteredFarmers
    : [...farmers.filter((farmer) => farmer.id === formData.partyId), ...filteredFarmers];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (advance > priorPaid && !formData.accountId) {
      toast.error('Choose the cash or bank account used for the advance payment.');
      return;
    }

    if (!formData.partyId) {
      toast.error('Please select a farmer!');
      return;
    }
    if (!formData.commodityId) {
      toast.error('Please select a crop!');
      return;
    }
    if (qty <= 0) {
      toast.error('Please enter a valid crop quantity!');
      return;
    }
    if (rate <= 0) {
      toast.error('Please enter a valid rate!');
      return;
    }

    if (!(await confirmAction({ title: isEditMode ? 'Update purchase?' : 'Record purchase?', description: 'This will update the farmer ledger and stock.', confirmLabel: isEditMode ? 'Update purchase' : 'Record purchase' }))) return;

    setSubmitting(true);

    try {
      const endpoint = isEditMode ? `/api/purchases/${initialData.id}` : '/api/purchases';
      const method = isEditMode ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          quantity: qty,
          rate: rate,
          labourCharges: labour,
          gstAmount: gst,
          otherExpenses: other,
          totalDeductions: deductions,
          advancePaid: advance,
          notes: isEditMode
            ? formData.notes
            : `${formData.notes ? formData.notes + ' | ' : ''}Bags: ${bagCount || 'N/A'}, Palledari: ₹${labour}`,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || `Failed to ${isEditMode ? 'update' : 'record'} purchase`);
      }

      toast.success(isEditMode ? 'Crop Purchase Voucher Updated Successfully!' : 'Crop Purchase Voucher Recorded Successfully!');
      if (onSuccess) onSuccess(json.data);
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="glass-modal rounded-2xl sm:rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 animate-in fade-in zoom-in duration-200 text-slate-900 dark:text-white my-auto max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="p-3.5 sm:p-5 border-b border-emerald-700/40 bg-gradient-to-r from-emerald-900 via-emerald-800 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-semibold shadow-md">
              <Wheat className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-sm sm:text-lg text-white">
                {isEditMode ? `Edit Crop Purchase (${initialData.purchaseNo})` : 'Record Crop Purchase Voucher'}
              </h2>
              <p className="text-[10px] sm:text-xs text-emerald-200/80 font-normal">Procurement Voucher, Palledari Charges & Settlement</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition hover:scale-105">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content */}
        <form onSubmit={handleSubmit} className="relative p-3.5 sm:p-6 space-y-3.5 sm:space-y-4 overflow-y-auto flex-1">
          {loadingData && (
            <div className="sticky top-0 z-10 -mx-1 flex items-center justify-center gap-2 rounded-xl bg-emerald-50/95 dark:bg-emerald-950/90 p-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <LoaderCircle className="h-4 w-4 animate-spin" /> Loading farmer, crop, and account details…
            </div>
          )}
          {/* Purchase Date & Farmer Selection Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="app-label">
                <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Purchase Date *
              </label>
              <input
                type="date"
                required
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="app-input"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="app-label mb-0">Select Farmer *</label>
                {!defaultFarmer && !isEditMode && (
                  <button
                    type="button"
                    onClick={() => setShowAddFarmerForm(true)}
                    className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-emerald-600/25 bg-emerald-600/10 px-2.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-600/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-300"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Add Farmer
                  </button>
                )}
              </div>
              {!defaultFarmer && !isEditMode && (
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={farmerSearch}
                    onChange={(e) => setFarmerSearch(e.target.value)}
                    placeholder="Search name, code, or mobile number"
                    aria-label="Search farmers"
                    className="app-input pl-9"
                  />
                </div>
              )}
              <select
                value={formData.partyId}
                onChange={(e) => setFormData({ ...formData, partyId: e.target.value })}
                disabled={Boolean(defaultFarmer) || isEditMode}
                className="app-select disabled:opacity-70"
              >
                {!formData.partyId && <option value="">Select a farmer</option>}
                {displayedFarmers.map((f) => (
                  <option key={f.id} value={f.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {f.name} ({f.partyCode}) {f.phone ? `— ${f.phone}` : ''}
                  </option>
                ))}
              </select>
              {!defaultFarmer && !isEditMode && farmerSearch && filteredFarmers.length === 0 && (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">No farmer matches. Add a new farmer to continue.</p>
              )}
            </div>
          </div>

          {/* Crop Commodity Selection + Dynamic Add New Crop Feature */}
          <div className="bg-emerald-500/5 p-4 rounded-2xl border border-emerald-500/15 space-y-3">
            <div className="flex items-center justify-between">
              <label className="app-label mb-0 text-emerald-800 dark:text-emerald-300">
                <Wheat className="w-3.5 h-3.5 text-amber-500" /> Crop *
              </label>
              <button
                type="button"
                onClick={() => setShowAddCropForm(!showAddCropForm)}
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add New Crop
              </button>
            </div>

            {/* Inline Add Crop Form Drawer */}
            {showAddCropForm && (
              <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-950 border border-amber-500/30 space-y-3 animate-in fade-in duration-150 shadow-md">
                <div className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center justify-between">
                  <span>Register New Crop/Commodity</span>
                  <button type="button" onClick={() => setShowAddCropForm(false)} className="text-slate-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Crop English Name (e.g. Soyabean)"
                    value={newCrop.name}
                    onChange={(e) => setNewCrop({ ...newCrop, name: e.target.value })}
                    className="app-input"
                  />
                  <input
                    type="text"
                    placeholder="Local / Alternative Name (e.g. Soybean)"
                    value={newCrop.localName}
                    onChange={(e) => setNewCrop({ ...newCrop, localName: e.target.value })}
                    className="app-input"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddNewCrop}
                  disabled={addingCrop}
                  className="w-full py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-2xl text-xs transition flex items-center justify-center gap-1 disabled:opacity-50 shadow-sm"
                >
                  <Check className="w-3.5 h-3.5" /> Save & Select Crop
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <select
                  value={formData.commodityId}
                  onChange={(e) => setFormData({ ...formData, commodityId: e.target.value })}
                  className="app-select"
                >
                  {commodities.map((c) => (
                    <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      {c.localName || c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={formData.unitId}
                  onChange={(e) => setFormData({ ...formData, unitId: e.target.value })}
                  className="app-select"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      Unit: {u.name} ({u.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={formData.godownId}
                  onChange={(e) => setFormData({ ...formData, godownId: e.target.value })}
                  className="app-select"
                >
                  {godowns.map((g) => (
                    <option key={g.id} value={g.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      Godown: {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Quantity & Rate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="app-label">
                <Scale className="w-3.5 h-3.5 text-amber-500" /> Quantity / Weight ({selectedUnit}) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="e.g. 100.00"
                  value={formData.quantity}
                  onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                  className="app-input pr-12 font-semibold text-slate-900 dark:text-white"
                />
                <span className="absolute right-3.5 top-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  {selectedUnit}
                </span>
              </div>
            </div>

            <div>
              <label className="app-label">
                <Calculator className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Rate per {selectedUnit} (₹/{selectedUnit}) *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-2.5 text-xs font-semibold text-slate-400">₹</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="e.g. 2200.00"
                  value={formData.rate}
                  onChange={(e) => setFormData({ ...formData, rate: e.target.value })}
                  className="app-input pl-8 font-semibold text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Palledari / Labour Pay Special Calculator Section */}
          <div className="bg-amber-500/5 p-4 rounded-2xl border border-amber-500/15 space-y-3">
            <div className="flex items-center justify-between">
              <label className="app-label mb-0 text-amber-800 dark:text-amber-300">
                Palledari / Labour Pay Calculator
              </label>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPalledariMode('PER_BAG')}
                  className={`px-2.5 py-1 rounded-xl font-semibold transition-colors duration-150 ${
                    palledariMode === 'PER_BAG'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  Per Bag
                </button>
                <button
                  type="button"
                  onClick={() => setPalledariMode('PER_QTL')}
                  className={`px-2.5 py-1 rounded-xl font-semibold transition-colors duration-150 ${
                    palledariMode === 'PER_QTL'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  Per Qtl
                </button>
                <button
                  type="button"
                  onClick={() => setPalledariMode('FIXED')}
                  className={`px-2.5 py-1 rounded-xl font-semibold transition-colors duration-150 ${
                    palledariMode === 'FIXED'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  Fixed
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              {palledariMode === 'PER_BAG' && (
                <div>
                  <label className="app-label">No. of Bags</label>
                  <input
                    type="number"
                    placeholder="e.g. 200 bags"
                    value={bagCount}
                    onChange={(e) => setBagCount(e.target.value)}
                    className="app-input"
                  />
                </div>
              )}

              <div>
                <label className="app-label">
                  {palledariMode === 'PER_BAG' ? 'Rate per Bag (₹/Bag)' : palledariMode === 'PER_QTL' ? 'Rate per Qtl (₹/Qtl)' : 'Fixed Amount (₹)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="e.g. 20"
                  value={palledariRate}
                  onChange={(e) => setPalledariRate(e.target.value)}
                  className="app-input"
                />
              </div>

              <div>
                <label className="app-label">Palledari Borne By</label>
                <select
                  value={formData.labourPaidBy}
                  onChange={(e) => setFormData({ ...formData, labourPaidBy: e.target.value })}
                  className="app-select text-xs font-semibold font-outfit"
                >
                  <option value="FARMER">Deduct from Farmer Payable (Mandi Standard)</option>
                  <option value="BUYER">Borne by Trader / Buyer</option>
                </select>
              </div>

              <div>
                <label className="app-label text-amber-700 dark:text-amber-400">
                  Calculated Labour Total (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.labourCharges}
                  onChange={(e) => setFormData({ ...formData, labourCharges: e.target.value })}
                  className="app-input font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30"
                />
              </div>
            </div>
          </div>

          {/* Other Charges & Deductions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="app-label">GST / Mandi Tax (₹)</label>
              <input
                type="number"
                step="0.01"
                placeholder="0"
                value={formData.gstAmount}
                onChange={(e) => setFormData({ ...formData, gstAmount: e.target.value })}
                className="app-input"
              />
            </div>

            <div>
              <label className="app-label">Freight / Other Expenses (₹)</label>
              <input
                type="number"
                step="0.01"
                placeholder="0"
                value={formData.otherExpenses}
                onChange={(e) => setFormData({ ...formData, otherExpenses: e.target.value })}
                className="app-input"
              />
            </div>

            <div>
              <label className="app-label text-rose-600 dark:text-rose-400">
                Other Deductions (Moisture/Bags) (₹)
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="0"
                value={formData.totalDeductions}
                onChange={(e) => setFormData({ ...formData, totalDeductions: e.target.value })}
                className="app-input text-rose-600 dark:text-rose-300 border-rose-300 dark:border-rose-800/80"
              />
            </div>
          </div>

          {/* Settlement: Advance Paid & Promised Payment Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between">
                <label className="app-label text-emerald-700 dark:text-emerald-400">
                  <CreditCard className="w-3.5 h-3.5" /> {isEditMode ? 'Total Paid (₹)' : 'Advance Paid (₹)'}
                </label>
                {netAmount > 0 && dueAmount > 0 && (
                  <button
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, advancePaid: netAmount.toFixed(2) }))}
                    className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline mb-1"
                  >
                    Mark Full Paid
                  </button>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={formData.advancePaid}
                onChange={(e) => setFormData({ ...formData, advancePaid: e.target.value })}
                className="app-input font-semibold text-emerald-600 dark:text-emerald-400"
              />
            </div>

            <div>
              <label className="app-label">Payment Mode</label>
              <select
                value={formData.paymentMode}
                onChange={(e) => setFormData({ ...formData, paymentMode: e.target.value })}
                className="app-select"
              >
                <option value="CASH">CASH</option>
                <option value="BANK_TRANSFER">BANK TRANSFER</option>
                <option value="UPI">UPI / PhonePe / GPay</option>
                <option value="CHEQUE">CHEQUE</option>
              </select>
            </div>

            <div>
              <label className="app-label">Paying Account {advance > priorPaid ? '*' : ''}</label>
              <select
                required={advance > priorPaid}
                value={formData.accountId}
                onChange={(e) => setFormData({ ...formData, accountId: e.target.value })}
                className="app-select"
              >
                <option value="">Choose cash / bank account</option>
                {accounts.map((account) => <option key={account.id} value={account.id}>{account.name} ({account.accountType})</option>)}
              </select>
              {advance > priorPaid && accounts.length === 0 && <p className="text-[10px] text-rose-600 mt-1">Add an account in Accounting Ledger first.</p>}
            </div>

            <div>
              <label className="app-label text-amber-700 dark:text-amber-400">
                <Calendar className="w-3.5 h-3.5" /> Promised Pay Date
              </label>
              <input
                type="date"
                value={formData.promisedDate}
                onChange={(e) => setFormData({ ...formData, promisedDate: e.target.value })}
                className="app-input font-semibold text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800/60"
              />
            </div>
          </div>

          {/* Live Summary Calculation Box */}
          <div className="p-4 rounded-2xl bg-slate-900 text-white border border-emerald-500/30 space-y-2 shadow-md font-outfit">
            <div className="flex items-center justify-between text-xs text-slate-300 font-normal">
              <span>Gross Crop Value ({qty.toFixed(2)} {selectedUnit} × ₹{rate.toFixed(2)}):</span>
              <span className="font-semibold text-white">₹{grossCropValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>

            {isLabourDeductedFromFarmer && labour > 0 && (
              <div className="flex items-center justify-between text-xs text-rose-300 font-normal">
                <span>- Palledari / Labour Deduction (₹{palledariRate || 0}/{palledariMode === 'PER_BAG' ? 'bag' : 'qtl'}):</span>
                <span className="font-semibold text-rose-400">-₹{labour.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            )}

            {deductions > 0 && (
              <div className="flex items-center justify-between text-xs text-rose-300 font-normal">
                <span>- Other Deductions (Moisture/Bag):</span>
                <span className="font-semibold text-rose-400">-₹{deductions.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            )}

            {!isLabourDeductedFromFarmer && labour > 0 && (
              <div className="flex items-center justify-between text-xs text-emerald-300 font-normal">
                <span>Palledari Labour (Borne by Nawaz Traders):</span>
                <span className="font-semibold text-emerald-400">₹{labour.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (Paid by Buyer)</span>
              </div>
            )}

            {gst > 0 && (
              <div className="flex items-center justify-between text-xs text-slate-400 font-normal">
                <span>Mandi Shulk / Tax (Borne by Nawaz Traders):</span>
                <span className="font-semibold text-slate-300">₹{gst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            )}

            <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-slate-400 uppercase">Net Payable to Farmer</div>
                <div className="text-base font-extrabold text-emerald-400 font-mono">
                  ₹{netAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div className="text-right">
                <div className="text-[11px] font-medium text-amber-400 uppercase">Remaining Due Amount</div>
                <div className="text-base font-extrabold text-amber-400 font-mono">
                  ₹{dueAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {formData.promisedDate && (
              <div className="text-[11px] text-amber-300/90 font-normal flex items-center justify-end gap-1 pt-1">
                <Calendar className="w-3.5 h-3.5" /> Remaining payment due by: {new Date(formData.promisedDate).toLocaleDateString('en-IN')}
              </div>
            )}
          </div>

          {/* Remarks */}
          <div>
            <label className="app-label">Remarks / Transaction Notes</label>
            <input
              type="text"
              placeholder="e.g. Sharbati Wheat procurement, 200 bags unloaded at Main Godown"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="app-input"
            />
          </div>

          {/* Upload Purchase Slip */}
          <div className="bg-emerald-500/5 p-4 rounded-2xl border border-emerald-500/20 space-y-2">
            <label className="app-label mb-0 text-emerald-800 dark:text-emerald-300">
              <Upload className="w-3.5 h-3.5 text-amber-500" /> Upload Purchase Slip Scan / Photo
            </label>
            
            <div className="flex items-center gap-3">
              <label className="cursor-pointer px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl text-xs font-semibold transition flex items-center gap-2 shadow-sm">
                <Upload className="w-3.5 h-3.5" />
                {uploadingParchi ? 'Uploading Slip...' : 'Select File from Device'}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleParchiUpload}
                  disabled={uploadingParchi}
                  className="hidden"
                />
              </label>

              {formData.parchiUrl ? (
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-2xl border border-emerald-500/30">
                  <ImageIcon className="w-4 h-4 text-emerald-500" />
                  <a href={formData.parchiUrl} target="_blank" rel="noreferrer" className="underline hover:text-emerald-300 truncate max-w-[200px]">
                    View Uploaded Slip
                  </a>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, parchiUrl: '' })}
                    className="text-rose-500 hover:text-rose-700 ml-1 font-bold"
                    title="Remove File"
                  >
                    ×
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-slate-400 italic">Upload mandi paper receipt or digital slip scan</span>
              )}
            </div>
          </div>

          {/* Footer Submit Buttons */}
          <div className="sticky bottom-0 z-10 -mx-3.5 sm:-mx-6 -mb-3.5 sm:-mb-6 mt-1 flex flex-col-reverse gap-2 border-t border-slate-200 bg-white/95 px-3.5 pb-3.5 pt-3 backdrop-blur sm:mx-0 sm:mb-0 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:bg-white/95 sm:px-6 sm:pb-5 dark:border-slate-800 dark:bg-slate-950/95">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-2xl transition text-center"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingData}
              className="w-full sm:w-auto px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-semibold text-xs shadow-md transition flex items-center justify-center gap-2 disabled:opacity-50 min-h-[42px]"
            >
              {submitting ? <span className="inline-flex items-center gap-2"><LoaderCircle className="w-3.5 h-3.5 animate-spin" /> {isEditMode ? 'Saving changes…' : 'Saving purchase…'}</span> : loadingData ? 'Loading…' : (isEditMode ? 'Save Purchase Changes' : 'Record Crop Purchase')}
            </button>
          </div>
        </form>
      </div>
    </div>
    <FarmerFormModal
        isOpen={showAddFarmerForm}
        onClose={() => setShowAddFarmerForm(false)}
        onSuccess={(farmer) => {
          if (farmer?.id) {
            setFarmers((current) => [farmer, ...current.filter((item) => item.id !== farmer.id)]);
            setFormData((current) => ({ ...current, partyId: farmer.id }));
            setFarmerSearch('');
          } else {
            loadInitialData();
          }
          setShowAddFarmerForm(false);
        }}
      />
    </>
  );
}
