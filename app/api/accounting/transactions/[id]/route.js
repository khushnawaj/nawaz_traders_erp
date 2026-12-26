import { NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';
import { getNextVoucherNumber } from '@/server/services/sequenceService';
import { recalculatePartyLedgerBalances } from '@/server/services/purchaseService';

const readText = (value) => String(value || '').trim() || null;

async function createPartyPayment(tx, { entryId, partyId, date, amount, direction, paymentMode, accountName, referenceNo, notes }) {
  const party = await tx.party.findUnique({ where: { id: partyId }, select: { id: true, openingBalance: true, balanceType: true } });
  if (!party) throw new Error('Selected party was not found.');
  const latest = await tx.partyLedger.findFirst({ where: { partyId }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
  let signedBalance = new Decimal(0);
  if (latest) {
    const current = new Decimal(latest.runningBalance || 0);
    signedBalance = latest.balanceType === 'PAYABLE' ? current : current.negated();
  } else {
    const opening = new Decimal(party.openingBalance || 0);
    signedBalance = party.balanceType === 'PAYABLE' ? opening : opening.negated();
  }
  const isPaymentMade = direction === 'OUT';
  const nextBalance = isPaymentMade ? signedBalance.minus(amount) : signedBalance.plus(amount);
  const paymentType = isPaymentMade ? 'PAYMENT_MADE' : 'PAYMENT_RECEIVED';
  const paymentNo = await getNextVoucherNumber(tx, 'PAY', 'payment', 'paymentNo');
  const payment = await tx.payment.create({ data: {
    paymentNo, date, partyId, paymentType, paymentMode, amount, accountName,
    referenceNo: referenceNo || null, notes: notes || null, status: 'POSTED',
  } });
  await tx.partyLedger.create({ data: {
    partyId, date, voucherNo: paymentNo, voucherType: paymentType,
    debit: isPaymentMade ? amount : 0, credit: isPaymentMade ? 0 : amount,
    runningBalance: nextBalance.abs().toNumber(),
    balanceType: nextBalance.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE',
    narration: notes || `${paymentType === 'PAYMENT_MADE' ? 'Payment' : 'Receipt'} from ${accountName} (${paymentMode})`,
    referenceId: payment.id, status: 'POSTED',
  } });
  await tx.accountingTransaction.update({ where: { id: entryId }, data: { paymentId: payment.id } });
}

export async function PATCH(request, { params }) {
  const { errorResponse } = await requireApiAuth(request);
  if (errorResponse) return errorResponse;
  try {
    const body = await request.json();
    const amount = Number(body.amount);
    const date = body.date ? new Date(body.date) : new Date();
    if (!['IN', 'OUT', 'TRANSFER'].includes(body.direction) || !body.accountId || !Number.isFinite(amount) || amount <= 0 || Number.isNaN(date.getTime())) {
      return NextResponse.json({ success: false, error: 'Enter a valid date, account, direction, and positive amount.' }, { status: 400 });
    }
    const partyId = readText(body.partyId);
    const account = await prisma.accountingAccount.findFirst({ where: { id: body.accountId, isActive: true } });
    if (!account) return NextResponse.json({ success: false, error: 'Choose an active cash or bank account.' }, { status: 400 });

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.accountingTransaction.findUnique({ where: { id: params.id }, include: { payment: true } });
      if (!existing) throw new Error('Transaction not found.');
      if (existing.status !== 'POSTED') throw new Error('Only posted transactions can be edited.');
      if (existing.transferGroupId) {
        if (body.direction !== 'TRANSFER' || !body.destinationAccountId || body.destinationAccountId === body.accountId) throw new Error('Keep the transfer type and choose two different accounts.');
        const [source, destination] = await Promise.all([
          tx.accountingAccount.findFirst({ where: { id: body.accountId, isActive: true } }),
          tx.accountingAccount.findFirst({ where: { id: body.destinationAccountId, isActive: true } }),
        ]);
        if (!source || !destination) throw new Error('Choose two active cash or bank accounts.');
        const group = await tx.accountingTransaction.findMany({ where: { transferGroupId: existing.transferGroupId, status: 'POSTED' } });
        const outEntry = group.find((item) => item.direction === 'OUT');
        const inEntry = group.find((item) => item.direction === 'IN');
        if (!outEntry || !inEntry) throw new Error('Transfer pair is incomplete and cannot be edited.');
        const transferNotes = readText(body.notes);
        await tx.accountingTransaction.update({ where: { id: outEntry.id }, data: { accountId: source.id, amount, date, personName: readText(body.personName), referenceNo: readText(body.referenceNo), notes: `Transfer to ${destination.name}${transferNotes ? ` · ${transferNotes}` : ''}` } });
        await tx.accountingTransaction.update({ where: { id: inEntry.id }, data: { accountId: destination.id, amount, date, personName: readText(body.personName), referenceNo: readText(body.referenceNo), notes: `Transfer from ${source.name}${transferNotes ? ` · ${transferNotes}` : ''}` } });
        return tx.accountingTransaction.findUnique({ where: { id: outEntry.id }, include: { account: { select: { name: true, accountType: true } }, party: { select: { name: true } }, payment: { select: { id: true } } } });
      }
      if (body.direction === 'TRANSFER') throw new Error('To make a transfer, create a new transaction using the Transfer option.');

      const oldPartyId = existing.partyId;
      const paymentMode = String(body.paymentMode || 'CASH').toUpperCase();
      const incomingCheque = body.direction === 'IN' && paymentMode === 'CHEQUE';
      const nextChequeStatus = incomingCheque
        ? (['PENDING', 'CLEARED', 'CASHED', 'BOUNCED'].includes(existing.chequeStatus) ? existing.chequeStatus : 'PENDING')
        : 'NOT_APPLICABLE';
      if (existing.paymentId) {
        await tx.partyLedger.deleteMany({ where: { referenceId: existing.paymentId } });
        await tx.payment.deleteMany({ where: { id: existing.paymentId } });
      }
      await tx.accountingTransaction.update({
        where: { id: existing.id },
        data: {
          accountId: account.id, partyId, paymentId: null, date, direction: body.direction, amount,
          category: String(body.category || 'GENERAL').trim().slice(0, 80),
          personName: readText(body.personName), paymentMode, chequeStatus: nextChequeStatus,
          checkNumber: readText(body.checkNumber), checkOwner: readText(body.checkOwner),
          referenceNo: readText(body.referenceNo), notes: readText(body.notes),
        },
      });
      if (oldPartyId) await recalculatePartyLedgerBalances(tx, oldPartyId);
      if (partyId && nextChequeStatus !== 'PENDING' && nextChequeStatus !== 'BOUNCED') {
        await createPartyPayment(tx, {
          entryId: existing.id, partyId, date, amount, direction: body.direction,
          paymentMode, accountName: account.name,
          referenceNo: readText(body.checkNumber) || readText(body.referenceNo), notes: readText(body.notes),
        });
        await recalculatePartyLedgerBalances(tx, partyId);
      }
      return tx.accountingTransaction.findUnique({ where: { id: existing.id }, include: { account: { select: { name: true, accountType: true } }, party: { select: { name: true } }, payment: { select: { id: true } } } });
    });
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error('Failed to update accounting transaction:', error);
    const notFound = error.message === 'Transaction not found.';
    return NextResponse.json({ success: false, error: error.message || 'Failed to update transaction.' }, { status: notFound ? 404 : 400 });
  }
}

export async function POST(request, { params }) {
  const { errorResponse } = await requireApiAuth(request);
  if (errorResponse) return errorResponse;
  try {
    const body = await request.json();
    if (!body.accountId) return NextResponse.json({ success: false, error: 'Choose the account where the cheque money was received.' }, { status: 400 });
    const result = await prisma.$transaction(async (tx) => {
      const entry = await tx.accountingTransaction.findUnique({ where: { id: params.id } });
      if (!entry) throw new Error('Transaction not found.');
      if (entry.status !== 'POSTED' || entry.direction !== 'IN' || entry.paymentMode !== 'CHEQUE' || entry.chequeStatus !== 'PENDING') {
        throw new Error('Only a pending received cheque can be cashed or deposited.');
      }
      const account = await tx.accountingAccount.findFirst({ where: { id: body.accountId, isActive: true } });
      if (!account) throw new Error('Choose an active cash or bank account.');
      const chequeStatus = account.accountType === 'CASH' ? 'CASHED' : 'CLEARED';
      const updated = await tx.accountingTransaction.update({ where: { id: entry.id }, data: { accountId: account.id, chequeStatus } });
      if (entry.partyId) {
        await createPartyPayment(tx, {
          entryId: entry.id, partyId: entry.partyId, date: entry.date, amount: Number(entry.amount), direction: 'IN',
          paymentMode: 'CHEQUE', accountName: account.name,
          referenceNo: entry.checkNumber || entry.referenceNo, notes: entry.notes || `Cheque ${chequeStatus.toLowerCase()} into ${account.name}`,
        });
        await recalculatePartyLedgerBalances(tx, entry.partyId);
      }
      return tx.accountingTransaction.findUnique({ where: { id: updated.id }, include: { account: { select: { name: true, accountType: true } }, party: { select: { name: true } }, payment: { select: { id: true } } } });
    });
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error('Failed to cash or deposit cheque:', error);
    const notFound = error.message === 'Transaction not found.';
    return NextResponse.json({ success: false, error: error.message || 'Failed to update cheque.' }, { status: notFound ? 404 : 400 });
  }
}

export async function DELETE(request, { params }) {
  const { errorResponse } = await requireApiAuth(request);
  if (errorResponse) return errorResponse;
  try {
    await prisma.$transaction(async (tx) => {
      const entry = await tx.accountingTransaction.findUnique({ where: { id: params.id } });
      if (!entry) throw new Error('Transaction not found.');
      if (entry.status !== 'POSTED') throw new Error('This transaction is already cancelled.');
      const group = entry.transferGroupId
        ? await tx.accountingTransaction.findMany({ where: { transferGroupId: entry.transferGroupId, status: 'POSTED' } })
        : [entry];
      const partyIds = new Set();
      for (const item of group) {
        if (item.partyId) partyIds.add(item.partyId);
        if (item.paymentId) {
          await tx.partyLedger.deleteMany({ where: { referenceId: item.paymentId } });
          await tx.payment.deleteMany({ where: { id: item.paymentId } });
        }
        await tx.accountingTransaction.update({ where: { id: item.id }, data: { status: 'CANCELLED', paymentId: null } });
      }
      for (const partyId of partyIds) await recalculatePartyLedgerBalances(tx, partyId);
    });
    return NextResponse.json({ success: true, message: 'Transaction cancelled.' });
  } catch (error) {
    console.error('Failed to cancel accounting transaction:', error);
    const notFound = error.message === 'Transaction not found.';
    return NextResponse.json({ success: false, error: error.message || 'Failed to cancel transaction.' }, { status: notFound ? 404 : 400 });
  }
}
