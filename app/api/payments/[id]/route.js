import { NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';
import { postPaymentToAccounting } from '@/server/services/accountingService';
import { recalculatePartyLedgerBalances } from '@/server/services/purchaseService';

async function getPaymentAndGuard(id) {
  const payment = await prisma.payment.findUnique({
    where: { id },
    include: { party: { select: { id: true, name: true } }, accountingEntry: { select: { id: true, category: true } } },
  });
  if (!payment) return { error: 'Payment not found', status: 404 };
  const purchases = await prisma.purchase.findMany({ where: { partyId: payment.partyId }, select: { purchaseNo: true } });
  if (purchases.some((purchase) => payment.notes?.includes(purchase.purchaseNo)) ||
      ['FARMER PURCHASE ADVANCE', 'FARMER PURCHASE PAYMENT', 'FARMER KHET ADVANCE'].includes(payment.accountingEntry?.category) ||
      payment.notes?.includes('Farmer Khet Advance Disbursed')) {
    return { error: 'This payment belongs to a purchase voucher. Edit or remove it from the purchase record.', status: 409 };
  }
  return { payment };
}

export async function PUT(request, { params }) {
  try {
    const { errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;
    const { id } = await params;
    const guarded = await getPaymentAndGuard(id);
    if (guarded.error) return NextResponse.json({ success: false, error: guarded.error }, { status: guarded.status });
    const { payment } = guarded;
    const body = await request.json();
    const amount = new Decimal(body.amount || 0);
    if (!amount.isFinite() || amount.lte(0) || !body.date || !body.accountId) {
      return NextResponse.json({ success: false, error: 'Enter a valid date, amount, and cash or bank account.' }, { status: 400 });
    }
    const paymentType = body.paymentType || payment.paymentType;
    if (!['PAYMENT_MADE', 'PAYMENT_RECEIVED', 'ADVANCE_GIVEN'].includes(paymentType)) {
      return NextResponse.json({ success: false, error: 'Choose a valid payment type.' }, { status: 400 });
    }
    const date = new Date(body.date);
    if (Number.isNaN(date.getTime())) return NextResponse.json({ success: false, error: 'Enter a valid payment date.' }, { status: 400 });
    const paymentMode = body.paymentMode || payment.paymentMode;

    const updated = await prisma.$transaction(async (tx) => {
      const account = await tx.accountingAccount.findFirst({ where: { id: body.accountId, isActive: true } });
      if (!account) throw new Error('Choose an active cash or bank account.');
      const updatedPayment = await tx.payment.update({
        where: { id },
        data: { date, amount: amount.toNumber(), paymentType, paymentMode, accountName: account.name, referenceNo: body.referenceNo || null, notes: body.notes || null },
      });
      const isDebit = paymentType !== 'PAYMENT_RECEIVED';
      await tx.partyLedger.updateMany({
        where: { referenceId: id },
        data: {
          date,
          voucherType: paymentType,
          debit: isDebit ? amount.toNumber() : 0,
          credit: isDebit ? 0 : amount.toNumber(),
          narration: body.notes || `Payment voucher ${payment.paymentNo} (${paymentMode})`,
        },
      });
      if (payment.accountingEntry) {
        await tx.accountingTransaction.update({
          where: { id: payment.accountingEntry.id },
          data: {
            date, accountId: account.id, direction: isDebit ? 'OUT' : 'IN', amount: amount.toNumber(),
            category: paymentType, personName: payment.party.name, paymentMode,
            checkNumber: paymentMode === 'CHEQUE' ? (body.referenceNo || null) : null,
            checkOwner: paymentMode === 'CHEQUE' ? payment.party.name : null,
            referenceNo: body.referenceNo || null, notes: body.notes || null,
            status: 'POSTED',
          },
        });
      } else {
        await postPaymentToAccounting(tx, {
          payment: updatedPayment, accountId: account.id, partyId: payment.partyId,
          direction: isDebit ? 'OUT' : 'IN', personName: payment.party.name,
          category: paymentType, paymentMode,
          checkNumber: paymentMode === 'CHEQUE' ? body.referenceNo : null,
          checkOwner: paymentMode === 'CHEQUE' ? payment.party.name : null,
          referenceNo: body.referenceNo, notes: body.notes,
        });
      }
      await recalculatePartyLedgerBalances(tx, payment.partyId);
      return updatedPayment;
    });
    return NextResponse.json({ success: true, message: 'Payment updated.', data: updated });
  } catch (error) {
    console.error('Error updating farmer payment:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to update payment.' }, { status: 400 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;
    const { id } = await params;
    const guarded = await getPaymentAndGuard(id);
    if (guarded.error) return NextResponse.json({ success: false, error: guarded.error }, { status: guarded.status });
    const { payment } = guarded;
    await prisma.$transaction(async (tx) => {
      await tx.partyLedger.deleteMany({ where: { referenceId: id } });
      await tx.accountingTransaction.deleteMany({ where: { paymentId: id } });
      await tx.payment.delete({ where: { id } });
      await recalculatePartyLedgerBalances(tx, payment.partyId);
    });
    return NextResponse.json({ success: true, message: 'Payment deleted.' });
  } catch (error) {
    console.error('Error deleting farmer payment:', error);
    return NextResponse.json({ success: false, error: error.message || 'Failed to delete payment.' }, { status: 400 });
  }
}
