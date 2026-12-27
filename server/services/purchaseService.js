import { prisma } from '@/lib/db/prisma';
import Decimal from 'decimal.js';
import { getNextVoucherNumber } from '@/server/services/sequenceService';
import { postPaymentToAccounting } from '@/server/services/accountingService';
import { sendSmsNotification, sendWhatsAppNotification, NOTIFICATION_TEMPLATES } from '@/lib/notifications/messagingService';
import { createNotification } from '@/server/services/notificationService';

/**
 * Create a new Crop Purchase Transaction from a Farmer
 */
export async function createPurchase(data) {
  const partyId = data.partyId;
  if (!partyId) throw new Error('Farmer (Party) is required');

  const party = await prisma.party.findUnique({ where: { id: partyId } });
  if (!party) throw new Error('Selected Farmer not found');

  // Fetch or fallback Godown
  let godownId = data.godownId;
  if (!godownId) {
    const mainGodown = await prisma.godown.findFirst({ where: { status: 'ACTIVE' } });
    if (!mainGodown) throw new Error('No active Godown found');
    godownId = mainGodown.id;
  }

  // Fetch or fallback Commodity
  let commodityId = data.commodityId;
  if (!commodityId) {
    const defaultCommodity = await prisma.commodity.findFirst({ where: { status: 'ACTIVE' } });
    if (!defaultCommodity) throw new Error('No active Commodity found');
    commodityId = defaultCommodity.id;
  }

  // Fetch Unit
  let unitId = data.unitId;
  let unit = null;
  if (unitId) {
    unit = await prisma.unit.findUnique({ where: { id: unitId } });
  }
  if (!unit) {
    unit = await prisma.unit.findFirst({ where: { code: 'QTL' } }) || await prisma.unit.findFirst({ where: { isBaseUnit: true } });
  }

  // Calculate Weights & Financials
  const displayQty = new Decimal(data.quantity || 0);
  const ratePerUnit = new Decimal(data.rate || 0);
  const conversionFactor = new Decimal(unit?.baseConversionFactor || 100.0); // Default Quintal = 100 KG
  const baseWeightKg = displayQty.times(conversionFactor);

  const grossAmount = displayQty.times(ratePerUnit);

  const labourCharges = new Decimal(data.labourCharges || 0);
  const labourPaidBy = data.labourPaidBy || 'FARMER'; // FARMER (deduct from farmer) or BUYER (borne by buyer)

  // Mandi Tax / GST (statutory market cess paid by buyer or accounted separately)
  let gstAmount = new Decimal(data.gstAmount || 0);
  if (data.mandiTaxPercent && parseFloat(data.mandiTaxPercent) > 0) {
    const taxRate = new Decimal(data.mandiTaxPercent).dividedBy(100);
    gstAmount = grossAmount.times(taxRate);
  }

  const otherExpenses = new Decimal(data.otherExpenses || 0);
  const baseDeductions = new Decimal(data.totalDeductions || 0);

  // Palledari/Labour charged to farmer is deducted from Gross Crop Value to get Net Farmer Payable
  const labourDeduction = labourPaidBy === 'FARMER' ? labourCharges : new Decimal(0);

  // Net Amount Payable to Farmer = Gross Crop Value - Deductions (Moisture, Gunny Bag, Farmer Labour)
  const totalDeductions = baseDeductions.plus(labourDeduction);
  const netAmount = Decimal.max(0, grossAmount.minus(totalDeductions));

  const advancePaid = new Decimal(data.advancePaid || 0);
  const dueAmount = Decimal.max(0, netAmount.minus(advancePaid));

  let paymentStatus = 'UNPAID';
  if (dueAmount.lessThanOrEqualTo(0)) {
    paymentStatus = 'PAID';
  } else if (advancePaid.greaterThan(0)) {
    paymentStatus = 'PARTIAL';
  }

  const promisedDate = data.promisedDate ? new Date(data.promisedDate) : null;

  // Execute in DB Transaction
  const newPurchase = await prisma.$transaction(async (tx) => {
    // Generate atomic sequence voucher number inside transaction
    const purchaseNo = await getNextVoucherNumber(tx, 'PUR', 'purchase', 'purchaseNo');

    // 1. Create Purchase Entry
    const purchase = await tx.purchase.create({
      data: {
        purchaseNo,
        date: data.date ? new Date(data.date) : new Date(),
        partyId,
        godownId,
        grossAmount: grossAmount.toNumber(),
        labourCharges: labourCharges.toNumber(),
        gstAmount: gstAmount.toNumber(),
        otherExpenses: otherExpenses.toNumber(),
        totalDeductions: totalDeductions.toNumber(),
        netAmount: netAmount.toNumber(),
        paidAmount: advancePaid.toNumber(),
        dueAmount: dueAmount.toNumber(),
        promisedDate,
        paymentStatus,
        parchiUrl: data.parchiUrl || null,
        notes: data.notes || `Crop purchase: ${displayQty.toString()} ${unit?.code || 'QTL'} @ ₹${ratePerUnit.toString()}/unit`,
      },
    });

    // 2. Create Purchase Item
    await tx.purchaseItem.create({
      data: {
        purchaseId: purchase.id,
        commodityId,
        unitId: unit.id,
        netWeightKg: baseWeightKg.toNumber(),
        displayQuantity: displayQty.toNumber(),
        ratePerUnit: ratePerUnit.toNumber(),
        amount: grossAmount.toNumber(),
      },
    });

    // 3. Update Farmer Khaata Ledger (Credit Purchase Amount)
    const currentPartyLedger = await tx.partyLedger.findFirst({
      where: { partyId },
      orderBy: { createdAt: 'desc' },
    });

    // Signed balance convention: PAYABLE is positive (+), RECEIVABLE is negative (-)
    let signedBal = new Decimal(0);
    if (currentPartyLedger) {
      const balVal = new Decimal(currentPartyLedger.runningBalance || 0);
      signedBal = currentPartyLedger.balanceType === 'PAYABLE' ? balVal : balVal.negated();
    } else {
      const openVal = new Decimal(party.openingBalance || 0);
      signedBal = party.balanceType === 'PAYABLE' ? openVal : openVal.negated();
    }

    // Purchases increase Payable amount to Farmer (+netAmount)
    const signedAfterPurchase = signedBal.plus(netAmount);
    const newBalAfterPurchase = signedAfterPurchase.abs();
    const balTypeAfterPurchase = signedAfterPurchase.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE';

    await tx.partyLedger.create({
      data: {
        partyId,
        voucherNo: purchaseNo,
        voucherType: 'PURCHASE',
        debit: 0.0,
        credit: netAmount.toNumber(),
        runningBalance: newBalAfterPurchase.toNumber(),
        balanceType: balTypeAfterPurchase,
        narration: `Crop Purchase: ${displayQty.toString()} ${unit?.code || 'QTL'} (Ref: ${purchaseNo})`,
        referenceId: purchase.id,
      },
    });

    let currentSignedBal = signedAfterPurchase;

    // 4. Record Advance Payment if Advance Paid > 0
    if (advancePaid.greaterThan(0)) {
      const payNo = await getNextVoucherNumber(tx, 'PAY', 'payment', 'paymentNo');

      const payment = await tx.payment.create({
        data: {
          paymentNo: payNo,
          date: data.date ? new Date(data.date) : new Date(),
          partyId,
          paymentType: 'PAYMENT_MADE',
          paymentMode: data.paymentMode || 'CASH',
          amount: advancePaid.toNumber(),
          accountName: 'Main Cash Account',
          notes: `Advance paid for Crop Purchase ${purchaseNo}`,
        },
      });

      if (data.accountId) {
        await postPaymentToAccounting(tx, {
          payment,
          accountId: data.accountId,
          partyId,
          direction: 'OUT',
          personName: party.name,
          category: 'FARMER PURCHASE ADVANCE',
          paymentMode: data.paymentMode || 'CASH',
          checkNumber: data.paymentMode === 'CHEQUE' ? data.referenceNo : null,
          checkOwner: data.paymentMode === 'CHEQUE' ? 'Nawaz Traders' : null,
          referenceNo: data.referenceNo,
          notes: `Advance payment for Crop Purchase ${purchaseNo}`,
        });
      }

      // Advance payment reduces Payable (-advancePaid)
      currentSignedBal = currentSignedBal.minus(advancePaid);
      const newBalAfterAdvance = currentSignedBal.abs();
      const balTypeAfterAdvance = currentSignedBal.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE';

      await tx.partyLedger.create({
        data: {
          partyId,
          voucherNo: payNo,
          voucherType: 'PAYMENT_MADE',
          debit: advancePaid.toNumber(),
          credit: 0.0,
          runningBalance: newBalAfterAdvance.toNumber(),
          balanceType: balTypeAfterAdvance,
          narration: `Advance Payment for ${purchaseNo}`,
          referenceId: payment.id,
        },
      });
    }

    // 4b. Auto-Settle pending Kirana Store Udhaar for Farmer (Inter-Entity Reimbursement Settlement)
    const pendingKiranaSales = await tx.kiranaSale.findMany({
      where: { partyId, dueAmount: { gt: 0 } },
      orderBy: { createdAt: 'asc' },
    });

    if (pendingKiranaSales.length > 0) {
      const totalKiranaDue = pendingKiranaSales.reduce((sum, s) => sum + parseFloat(s.dueAmount), 0);
      const userSpecifiedDeduction = data.storeUdhaarDeducted !== undefined ? parseFloat(data.storeUdhaarDeducted) : undefined;
      const settleAmt = userSpecifiedDeduction !== undefined 
        ? Math.min(userSpecifiedDeduction, totalKiranaDue)
        : Math.min(totalKiranaDue, netAmount.toNumber());

      if (settleAmt > 0) {
        let remainingToSettle = settleAmt;
        for (const sale of pendingKiranaSales) {
          if (remainingToSettle <= 0) break;

          const saleDue = parseFloat(sale.dueAmount);
          const applyAmt = Math.min(saleDue, remainingToSettle);
          const newPaid = parseFloat(sale.paidAmount) + applyAmt;
          const newDue = saleDue - applyAmt;

          await tx.kiranaSale.update({
            where: { id: sale.id },
            data: {
              paidAmount: newPaid,
              dueAmount: newDue,
              paymentStatus: newDue <= 0 ? 'PAID' : 'PARTIAL',
            },
          });

          remainingToSettle -= applyAmt;
        }

        // Post Jama transaction to Payment for Kirana Store Passbook
        const jamaPaymentNo = `JAMA-ERP-${Date.now().toString().slice(-6)}`;
        await tx.payment.create({
          data: {
            paymentNo: jamaPaymentNo,
            partyId,
            amount: settleAmt,
            paymentType: 'PAYMENT_RECEIVED',
            paymentMode: 'ERP_GRAIN_SETTLEMENT',
            notes: `Reimbursed to Kirana Store via Grain ERP Settlement against Crop Purchase #${purchaseNo}`,
            status: 'POSTED',
          },
        });

        // Mark corresponding AdvanceRequests as SETTLED
        await tx.advanceRequest.updateMany({
          where: { partyId, requestType: 'FARMER', disbursedMode: 'KIRANA_STORE_CREDIT', status: 'APPROVED' },
          data: { status: 'SETTLED', notes: `Settled against Crop Purchase #${purchaseNo}` },
        });

        // Add PartyLedger entry showing Store Udhaar Reimbursement Settlement
        currentSignedBal = currentSignedBal.minus(new Decimal(settleAmt));
        const finalBalAfterSettle = currentSignedBal.abs();
        const balTypeAfterSettle = currentSignedBal.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE';

        await tx.partyLedger.create({
          data: {
            partyId,
            voucherNo: jamaPaymentNo,
            voucherType: 'STORE_ADVANCE_SETTLEMENT',
            debit: settleAmt,
            credit: 0.0,
            runningBalance: finalBalAfterSettle.toNumber(),
            balanceType: balTypeAfterSettle,
            narration: `Kirana Store Udhaar Advance settled & reimbursed against Crop Purchase #${purchaseNo}`,
            referenceId: purchase.id,
          },
        });
      }
    }

    // 5. Create Stock Movement Entry (Stock IN to Godown)
    await tx.stockMovement.create({
      data: {
        commodityId,
        godownId,
        movementType: 'PURCHASE_IN',
        displayQuantity: displayQty.toNumber(),
        displayUnit: unit?.code || 'QTL',
        baseQuantityKg: baseWeightKg.toNumber(),
        referenceNo: purchaseNo,
        purchaseId: purchase.id,
      },
    });

    return purchase;
  });

  // Trigger Farmer SMS/WhatsApp Notification with Full Detailed Breakdown
  if (party.phone) {
    const commodityObj = await prisma.commodity.findUnique({ where: { id: commodityId } });
    const commodityName = commodityObj?.localName || commodityObj?.name || 'धान / गेहूँ';

    const breakdownMessage = NOTIFICATION_TEMPLATES.CROP_PURCHASE_DETAILED_BREAKDOWN_HINDI({
      farmerName: party.name,
      voucherNo: newPurchase.purchaseNo,
      commodity: commodityName,
      quantityQtl: displayQty.toString(),
      ratePerQtl: ratePerUnit.toString(),
      grossAmount: grossAmount.toString(),
      labourCharges: labourCharges.toString(),
      gstAmount: gstAmount.toString(),
      deductions: totalDeductions.toString(),
      netAmount: netAmount.toString(),
      advancePaid: advancePaid.toString(),
      dueAmount: dueAmount.toString(),
      promisedDate: promisedDate ? promisedDate.toLocaleDateString('en-IN') : null,
    });

    sendSmsNotification({ phone: party.phone, message: breakdownMessage }).catch(console.error);
    sendWhatsAppNotification({ phone: party.phone, message: breakdownMessage }).catch(console.error);
  }

  // Create persistent dynamic notification for management staff/accountants
  createNotification({
    userId: null,
    targetRole: 'ACCOUNTANT',
    title: 'New Crop Purchase Recorded',
    message: `${newPurchase.purchaseNo}: ${displayQty.toString()} QTL Paddy procured from ${party.name}. Net: ₹${netAmount.toString()}`,
    type: 'PURCHASE',
    link: `/purchases/${newPurchase.id}`,
  }).catch(console.error);

  return newPurchase;
}

/**
 * Get List of Purchases with Enhanced Filters
 */
export async function getPurchases({ partyId = '', godownId = '', paymentStatus = '', limit = 100 } = {}) {
  const where = {};
  if (partyId) where.partyId = partyId;
  if (godownId) where.godownId = godownId;
  if (paymentStatus) where.paymentStatus = paymentStatus;

  const purchases = await prisma.purchase.findMany({
    where,
    orderBy: { date: 'desc' },
    take: limit,
    include: {
      party: { select: { id: true, name: true, partyCode: true, phone: true } },
      godown: { select: { id: true, name: true, code: true } },
      items: {
        include: {
          commodity: { select: { id: true, name: true, localName: true } },
          unit: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  return purchases;
}

/**
 * Soft Cancel Purchase Transaction & Post Reversing Ledger Entry
 */
export async function cancelPurchase(purchaseId) {
  return await prisma.$transaction(async (tx) => {
    const purchase = await tx.purchase.findUnique({
      where: { id: purchaseId },
      include: { items: true },
    });

    if (!purchase) throw new Error('Purchase record not found');
    if (purchase.status === 'CANCELLED') throw new Error('Purchase is already cancelled');

    // 1. Update purchase status
    await tx.purchase.update({
      where: { id: purchaseId },
      data: { status: 'CANCELLED' },
    });

    // 2. Reverse stock movement (Outflow of canceled purchase stock)
    for (const item of purchase.items) {
      await tx.stockMovement.create({
        data: {
          commodityId: item.commodityId,
          godownId: purchase.godownId,
          movementType: 'ADJUSTMENT_OUT',
          displayQuantity: item.displayQuantity,
          displayUnit: 'QTL',
          baseQuantityKg: new Decimal(item.netWeightKg).negated().toNumber(),
          referenceNo: `CANCEL-${purchase.purchaseNo}`,
          purchaseId: purchase.id,
        },
      });
    }

    // 3. Post reversing entry in PartyLedger (Debit to reduce Farmer Payable)
    const currentPartyLedger = await tx.partyLedger.findFirst({
      where: { partyId: purchase.partyId },
      orderBy: { createdAt: 'desc' },
    });

    let signedBal = new Decimal(0);
    if (currentPartyLedger) {
      const balVal = new Decimal(currentPartyLedger.runningBalance || 0);
      signedBal = currentPartyLedger.balanceType === 'PAYABLE' ? balVal : balVal.negated();
    }
    const cancelAmt = new Decimal(purchase.netAmount);
    const newSignedBal = signedBal.minus(cancelAmt);
    const newBal = newSignedBal.abs();
    const balType = newSignedBal.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE';

    await tx.partyLedger.create({
      data: {
        partyId: purchase.partyId,
        voucherNo: `CNL-${purchase.purchaseNo}`,
        voucherType: 'PURCHASE_CANCELLED',
        debit: cancelAmt.toNumber(),
        credit: 0.0,
        runningBalance: newBal.toNumber(),
        balanceType: balType,
        narration: `Reversal of Canceled Purchase Voucher ${purchase.purchaseNo}`,
        referenceId: purchase.id,
        status: 'POSTED',
      },
    });

    return { success: true, message: `Purchase ${purchase.purchaseNo} successfully cancelled.` };
  });
}

/**
 * Recalculate chronological running balances on PartyLedger entries for a party.
 */
export async function recalculatePartyLedgerBalances(tx, partyId) {
  const [party, entries] = await Promise.all([
    tx.party.findUnique({
      where: { id: partyId },
      select: { openingBalance: true, balanceType: true },
    }),
    tx.partyLedger.findMany({
      where: { partyId },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    }),
  ]);

  if (entries.length === 0) return;

  let signedBal = new Decimal(0);
  if (entries[0].voucherType !== 'OPENING_BALANCE' && party) {
    const openVal = new Decimal(party.openingBalance || 0);
    signedBal = party.balanceType === 'PAYABLE' ? openVal : openVal.negated();
  }

  for (const entry of entries) {
    const credit = new Decimal(entry.credit || 0);
    const debit = new Decimal(entry.debit || 0);
    signedBal = signedBal.plus(credit).minus(debit);

    const newBal = signedBal.abs().toNumber();
    const newType = signedBal.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE';

    if (parseFloat(entry.runningBalance) !== newBal || entry.balanceType !== newType) {
      await tx.partyLedger.update({
        where: { id: entry.id },
        data: { runningBalance: newBal, balanceType: newType },
      });
    }
  }
}

/**
 * Record a payment against an UNPAID or PARTIAL purchase voucher to mark it PARTIAL or PAID.
 */
export async function settlePurchasePayment(purchaseId, data = {}) {
  return await prisma.$transaction(async (tx) => {
    const purchase = await tx.purchase.findUnique({
      where: { id: purchaseId },
      include: { party: true },
    });

    if (!purchase) throw new Error('Purchase voucher not found');
    if (purchase.status === 'CANCELLED') throw new Error('Cannot pay a cancelled purchase voucher');

    const netAmount = new Decimal(purchase.netAmount || 0);
    const alreadyPaid = new Decimal(purchase.paidAmount || 0);
    const currentDue = Decimal.max(0, netAmount.minus(alreadyPaid));

    if (currentDue.lessThanOrEqualTo(0)) {
      throw new Error('This purchase voucher is already fully paid');
    }

    const payAmt = data.amount !== undefined && data.amount !== '' && data.amount !== null
      ? new Decimal(data.amount)
      : currentDue;

    if (payAmt.lessThanOrEqualTo(0)) {
      throw new Error('Payment amount must be greater than 0');
    }
    if (payAmt.greaterThan(currentDue)) {
      throw new Error(`Payment amount (₹${payAmt.toFixed(2)}) cannot exceed remaining due (₹${currentDue.toFixed(2)})`);
    }

    const newPaidAmount = alreadyPaid.plus(payAmt);
    const newDueAmount = Decimal.max(0, netAmount.minus(newPaidAmount));
    const paymentStatus = newDueAmount.lessThanOrEqualTo(0) ? 'PAID' : 'PARTIAL';
    const paymentMode = data.paymentMode || 'CASH';
    const pmtDate = data.date ? new Date(data.date) : new Date();

    const updatedPurchase = await tx.purchase.update({
      where: { id: purchaseId },
      data: {
        paidAmount: newPaidAmount.toNumber(),
        dueAmount: newDueAmount.toNumber(),
        paymentStatus,
      },
    });

    const payNo = await getNextVoucherNumber(tx, 'PAY', 'payment', 'paymentNo');
    const payment = await tx.payment.create({
      data: {
        paymentNo: payNo,
        date: pmtDate,
        partyId: purchase.partyId,
        paymentType: 'PAYMENT_MADE',
        paymentMode,
        amount: payAmt.toNumber(),
        accountName: data.accountName || 'Main Cash Account',
        referenceNo: data.referenceNo || null,
        notes: data.notes || `Settlement payment for Crop Purchase ${purchase.purchaseNo}`,
        status: 'POSTED',
      },
    });
    if (data.accountId) {
      await postPaymentToAccounting(tx, {
        payment,
        accountId: data.accountId,
        partyId: purchase.partyId,
        direction: 'OUT',
        personName: purchase.party?.name,
        category: 'FARMER PURCHASE PAYMENT',
        paymentMode,
        checkNumber: paymentMode === 'CHEQUE' ? data.referenceNo : null,
        checkOwner: paymentMode === 'CHEQUE' ? 'Nawaz Traders' : null,
        referenceNo: data.referenceNo,
        notes: data.notes || `Payment for Crop Purchase ${purchase.purchaseNo}`,
      });
    }

    const latestLedger = await tx.partyLedger.findFirst({
      where: { partyId: purchase.partyId },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });

    let signedBal = new Decimal(0);
    if (latestLedger) {
      const balVal = new Decimal(latestLedger.runningBalance || 0);
      signedBal = latestLedger.balanceType === 'PAYABLE' ? balVal : balVal.negated();
    } else if (purchase.party) {
      const openVal = new Decimal(purchase.party.openingBalance || 0);
      signedBal = purchase.party.balanceType === 'PAYABLE' ? openVal : openVal.negated();
    }

    const nextSignedBal = signedBal.minus(payAmt);
    await tx.partyLedger.create({
      data: {
        partyId: purchase.partyId,
        date: pmtDate,
        voucherNo: payNo,
        voucherType: 'PAYMENT_MADE',
        debit: payAmt.toNumber(),
        credit: 0.0,
        runningBalance: nextSignedBal.abs().toNumber(),
        balanceType: nextSignedBal.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE',
        narration: data.notes || `Payment for Crop Purchase ${purchase.purchaseNo} (${paymentMode})`,
        referenceId: payment.id,
        status: 'POSTED',
      },
    });

    await recalculatePartyLedgerBalances(tx, purchase.partyId);

    return { purchase: updatedPurchase, payment };
  });
}

/**
 * Update an existing Crop Purchase Voucher and synchronize items, stock, and party ledger.
 */
export async function updatePurchase(purchaseId, data) {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.purchase.findUnique({
      where: { id: purchaseId },
      include: { items: true, party: true },
    });

    if (!existing) throw new Error('Purchase voucher not found');
    if (existing.status === 'CANCELLED') throw new Error('Cancelled purchase vouchers cannot be edited');

    const existingItem = existing.items?.[0];
    const godownId = data.godownId || existing.godownId;
    const commodityId = data.commodityId || existingItem?.commodityId;
    const unitId = data.unitId || existingItem?.unitId;

    const unit = unitId ? await tx.unit.findUnique({ where: { id: unitId } }) : null;
    const conversionFactor = new Decimal(unit?.baseConversionFactor || 100.0);

    const displayQty = new Decimal(data.quantity ?? existingItem?.displayQuantity ?? 0);
    const ratePerUnit = new Decimal(data.rate ?? existingItem?.ratePerUnit ?? 0);

    if (displayQty.lessThanOrEqualTo(0)) throw new Error('Valid quantity is required');
    if (ratePerUnit.lessThanOrEqualTo(0)) throw new Error('Valid rate is required');

    const baseWeightKg = displayQty.times(conversionFactor);
    const grossAmount = displayQty.times(ratePerUnit);

    const labourCharges = new Decimal(data.labourCharges ?? existing.labourCharges ?? 0);
    const labourPaidBy = data.labourPaidBy || 'FARMER';
    const gstAmount = new Decimal(data.gstAmount ?? existing.gstAmount ?? 0);
    const otherExpenses = new Decimal(data.otherExpenses ?? existing.otherExpenses ?? 0);
    const baseDeductions = new Decimal(data.totalDeductions ?? 0);

    const labourDeduction = labourPaidBy === 'FARMER' ? labourCharges : new Decimal(0);
    const totalDeductions = baseDeductions.plus(labourDeduction);
    const netAmount = Decimal.max(0, grossAmount.minus(totalDeductions));

    const oldPaid = new Decimal(existing.paidAmount || 0);
    const requestedPaid = data.advancePaid !== undefined && data.advancePaid !== ''
      ? Decimal.max(0, new Decimal(data.advancePaid))
      : oldPaid;
    const newPaid = Decimal.min(netAmount, requestedPaid);
    const dueAmount = Decimal.max(0, netAmount.minus(newPaid));

    let paymentStatus = 'UNPAID';
    if (dueAmount.lessThanOrEqualTo(0)) {
      paymentStatus = 'PAID';
    } else if (newPaid.greaterThan(0)) {
      paymentStatus = 'PARTIAL';
    }

    const purchaseDate = data.date ? new Date(data.date) : existing.date;
    const promisedDate = data.promisedDate ? new Date(data.promisedDate) : (data.promisedDate === '' ? null : existing.promisedDate);

    // 1. Update Purchase
    const updatedPurchase = await tx.purchase.update({
      where: { id: purchaseId },
      data: {
        date: purchaseDate,
        godownId,
        grossAmount: grossAmount.toNumber(),
        labourCharges: labourCharges.toNumber(),
        gstAmount: gstAmount.toNumber(),
        otherExpenses: otherExpenses.toNumber(),
        totalDeductions: totalDeductions.toNumber(),
        netAmount: netAmount.toNumber(),
        paidAmount: newPaid.toNumber(),
        dueAmount: dueAmount.toNumber(),
        promisedDate,
        paymentStatus,
        parchiUrl: data.parchiUrl !== undefined ? (data.parchiUrl || null) : existing.parchiUrl,
        notes: data.notes !== undefined ? data.notes : existing.notes,
      },
    });

    // 2. Update PurchaseItem
    if (existingItem) {
      await tx.purchaseItem.update({
        where: { id: existingItem.id },
        data: {
          commodityId,
          unitId: unit?.id || existingItem.unitId,
          netWeightKg: baseWeightKg.toNumber(),
          displayQuantity: displayQty.toNumber(),
          ratePerUnit: ratePerUnit.toNumber(),
          amount: grossAmount.toNumber(),
        },
      });
    } else {
      await tx.purchaseItem.create({
        data: {
          purchaseId,
          commodityId,
          unitId: unit?.id || unitId,
          netWeightKg: baseWeightKg.toNumber(),
          displayQuantity: displayQty.toNumber(),
          ratePerUnit: ratePerUnit.toNumber(),
          amount: grossAmount.toNumber(),
        },
      });
    }

    // 3. Update StockMovement
    const stockMovement = await tx.stockMovement.findFirst({
      where: { purchaseId, movementType: 'PURCHASE_IN' },
    });
    if (stockMovement) {
      await tx.stockMovement.update({
        where: { id: stockMovement.id },
        data: {
          commodityId,
          godownId,
          displayQuantity: displayQty.toNumber(),
          displayUnit: unit?.code || stockMovement.displayUnit,
          baseQuantityKg: baseWeightKg.toNumber(),
        },
      });
    }

    // 4. Update Purchase PartyLedger entry
    const purchaseLedger = await tx.partyLedger.findFirst({
      where: { referenceId: purchaseId, voucherType: 'PURCHASE' },
    });
    if (purchaseLedger) {
      await tx.partyLedger.update({
        where: { id: purchaseLedger.id },
        data: {
          date: purchaseDate,
          credit: netAmount.toNumber(),
          narration: `Crop Purchase: ${displayQty.toString()} ${unit?.code || 'QTL'} (Ref: ${existing.purchaseNo})`,
        },
      });
    }

    // 5. Reconcile paidAmount delta with Payment & PartyLedger
    const paidDiff = newPaid.minus(oldPaid);
    if (paidDiff.greaterThan(0)) {
      const payNo = await getNextVoucherNumber(tx, 'PAY', 'payment', 'paymentNo');
      const payment = await tx.payment.create({
        data: {
          paymentNo: payNo,
          date: purchaseDate,
          partyId: existing.partyId,
          paymentType: 'PAYMENT_MADE',
          paymentMode: data.paymentMode || 'CASH',
          amount: paidDiff.toNumber(),
          accountName: 'Main Cash Account',
          notes: `Payment added for Crop Purchase ${existing.purchaseNo}`,
          status: 'POSTED',
        },
      });

      if (data.accountId) {
        await postPaymentToAccounting(tx, {
          payment,
          accountId: data.accountId,
          partyId: existing.partyId,
          direction: 'OUT',
          personName: existing.party?.name,
          category: 'FARMER PURCHASE PAYMENT',
          paymentMode: data.paymentMode || 'CASH',
          checkNumber: data.paymentMode === 'CHEQUE' ? data.referenceNo : null,
          checkOwner: data.paymentMode === 'CHEQUE' ? 'Nawaz Traders' : null,
          referenceNo: data.referenceNo,
          notes: `Payment added for Crop Purchase ${existing.purchaseNo}`,
        });
      }

      await tx.partyLedger.create({
        data: {
          partyId: existing.partyId,
          date: purchaseDate,
          voucherNo: payNo,
          voucherType: 'PAYMENT_MADE',
          debit: paidDiff.toNumber(),
          credit: 0.0,
          runningBalance: 0,
          balanceType: 'PAYABLE',
          narration: `Payment for ${existing.purchaseNo}`,
          referenceId: payment.id,
          status: 'POSTED',
        },
      });
    } else if (paidDiff.lessThan(0)) {
      let toReduce = paidDiff.abs();
      const linkedPayments = await tx.payment.findMany({
        where: {
          partyId: existing.partyId,
          paymentType: 'PAYMENT_MADE',
          notes: { contains: existing.purchaseNo },
        },
        orderBy: { createdAt: 'desc' },
      });

      for (const pmt of linkedPayments) {
        if (toReduce.lessThanOrEqualTo(0)) break;
        const pmtAmt = new Decimal(pmt.amount || 0);
        if (pmtAmt.lessThanOrEqualTo(toReduce)) {
          await tx.accountingTransaction.updateMany({
            where: { paymentId: pmt.id },
            data: { status: 'CANCELLED', paymentId: null },
          });
          await tx.partyLedger.deleteMany({ where: { referenceId: pmt.id } });
          await tx.payment.delete({ where: { id: pmt.id } });
          toReduce = toReduce.minus(pmtAmt);
        } else {
          const reducedAmt = pmtAmt.minus(toReduce).toNumber();
          await tx.payment.update({ where: { id: pmt.id }, data: { amount: reducedAmt } });
          await tx.accountingTransaction.updateMany({ where: { paymentId: pmt.id }, data: { amount: reducedAmt } });
          await tx.partyLedger.updateMany({ where: { referenceId: pmt.id }, data: { debit: reducedAmt } });
          toReduce = new Decimal(0);
        }
      }
    }

    // 6. Recalculate running balances across the party ledger
    await recalculatePartyLedgerBalances(tx, existing.partyId);

    return updatedPurchase;
  }, { maxWait: 10000, timeout: 30000 });
}
