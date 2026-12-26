import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';
import Decimal from 'decimal.js';
import { getNextVoucherNumber } from '@/server/services/sequenceService';
import { randomUUID } from 'crypto';
import { recalculatePartyLedgerBalances } from '@/server/services/purchaseService';

const ACCOUNTING_ROLES = ['OWNER', 'CO_OWNER', 'ADMIN', 'ACCOUNTANT'];

export async function GET(request) {
  const { errorResponse } = await requireApiAuth(request, ACCOUNTING_ROLES);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get('accountId');
    const transferGroupId = searchParams.get('transferGroupId');
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const date = {};
    const fromDate = from && !Number.isNaN(new Date(from).getTime()) ? new Date(`${from}T00:00:00`) : null;
    if (fromDate) date.gte = fromDate;
    if (to && !Number.isNaN(new Date(to).getTime())) {
      const end = new Date(`${to}T00:00:00`);
      end.setDate(end.getDate() + 1);
      date.lt = end;
    }

    const accountFilter = accountId ? { id: accountId, isActive: true } : { isActive: true };
    const [matchingAccounts, priorGroups, rawEntries] = await Promise.all([
      prisma.accountingAccount.findMany({
        where: accountFilter,
        select: { id: true, openingBalance: true },
      }),
      fromDate
        ? prisma.accountingTransaction.groupBy({
            by: ['direction'],
            where: {
              status: 'POSTED',
              ...(accountId ? { accountId } : {}),
              date: { lt: fromDate },
            },
            _sum: { amount: true },
          })
        : Promise.resolve([]),
      prisma.accountingTransaction.findMany({
        where: {
          status: 'POSTED',
          ...(accountId ? { accountId } : {}),
          ...(transferGroupId ? { transferGroupId } : {}),
          ...(Object.keys(date).length ? { date } : {}),
        },
        include: { account: { select: { name: true, accountType: true } }, party: { select: { name: true } }, payment: { select: { id: true } } },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const baseOpening = matchingAccounts.reduce((sum, acc) => sum + Number(acc.openingBalance || 0), 0);
    const priorIn = Number(priorGroups.find((g) => g.direction === 'IN')?._sum?.amount || 0);
    const priorOut = Number(priorGroups.find((g) => g.direction === 'OUT')?._sum?.amount || 0);
    const openingBalance = baseOpening + priorIn - priorOut;

    let running = openingBalance;
    let totalIn = 0;
    let totalOut = 0;
    const daily = new Map();
    const withBalance = rawEntries.map((entry) => {
      const amt = Number(entry.amount || 0);
      const dayKey = new Date(entry.date).toISOString().slice(0, 10);
      if (!daily.has(dayKey)) {
        daily.set(dayKey, { date: dayKey, openingBalance: running, totalIn: 0, totalOut: 0, creditedByMethod: {}, closingBalance: running });
      }
      const day = daily.get(dayKey);
      if (entry.direction === 'IN') {
        totalIn += amt;
        running += amt;
        day.totalIn += amt;
        const mode = entry.paymentMode || 'OTHER';
        day.creditedByMethod[mode] = (day.creditedByMethod[mode] || 0) + amt;
      } else {
        totalOut += amt;
        running -= amt;
        day.totalOut += amt;
      }
      day.closingBalance = running;
      return { ...entry, runningBalance: running };
    });

    const closingBalance = openingBalance + totalIn - totalOut;
    const reversed = withBalance.reverse();
    const entries = searchParams.get('all') === 'true' ? reversed : reversed.slice(0, 300);

    return NextResponse.json({
      success: true,
      data: entries,
      summary: {
        openingBalance,
        totalIn,
        totalOut,
        closingBalance,
      },
      dailySummaries: [...daily.values()],
    });
  } catch (error) {
    console.error('Failed to fetch accounting transactions:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch transactions' }, { status: 500 });
  }
}

export async function POST(request) {
  const { errorResponse } = await requireApiAuth(request, ACCOUNTING_ROLES);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const amount = Number(body.amount);
    const date = body.date ? new Date(body.date) : new Date();
    if (!body.accountId || !['IN', 'OUT', 'TRANSFER'].includes(body.direction) || !Number.isFinite(amount) || amount <= 0 || Number.isNaN(date.getTime())) {
      return NextResponse.json({ success: false, error: 'Enter an account, direction, positive amount, and valid date.' }, { status: 400 });
    }
    const account = await prisma.accountingAccount.findFirst({ where: { id: body.accountId, isActive: true } });
    if (!account) return NextResponse.json({ success: false, error: 'Choose an active cash or bank account.' }, { status: 400 });
    const partyId = String(body.partyId || '').trim() || null;
    const personName = String(body.personName || '').trim() || null;
    const paymentMode = String(body.paymentMode || 'CASH').toUpperCase();
    const checkNumber = String(body.checkNumber || '').trim() || null;
    const checkOwner = String(body.checkOwner || '').trim() || null;
    if (body.direction === 'TRANSFER' && (!body.destinationAccountId || body.destinationAccountId === account.id)) {
      return NextResponse.json({ success: false, error: 'Choose a different destination account for this transfer.' }, { status: 400 });
    }
    if (body.direction !== 'TRANSFER' && partyId && !(await prisma.party.findUnique({ where: { id: partyId }, select: { id: true } }))) {
      return NextResponse.json({ success: false, error: 'Selected party was not found.' }, { status: 400 });
    }

    const entry = await prisma.$transaction(async (tx) => {
      if (body.direction === 'TRANSFER') {
        const destination = await tx.accountingAccount.findFirst({ where: { id: body.destinationAccountId, isActive: true } });
        if (!destination) throw new Error('Choose an active destination account.');
        const transferGroupId = randomUUID();
        const common = { amount, category: 'ACCOUNT TRANSFER', personName, paymentMode: 'TRANSFER', referenceNo: String(body.referenceNo || '').trim() || null, transferGroupId };
        await tx.accountingTransaction.create({ data: { ...common, accountId: account.id, direction: 'OUT', date, notes: `Transfer to ${destination.name}${body.notes ? ` · ${String(body.notes).trim()}` : ''}` } });
        return tx.accountingTransaction.create({ data: { ...common, accountId: destination.id, direction: 'IN', date, notes: `Transfer from ${account.name}${body.notes ? ` · ${String(body.notes).trim()}` : ''}` }, include: { account: { select: { name: true, accountType: true } } } });
      }

      const created = await tx.accountingTransaction.create({
        data: {
          accountId: account.id,
          partyId,
          date,
          direction: body.direction,
          amount,
          category: String(body.category || 'GENERAL').trim().slice(0, 80),
          personName,
          paymentMode,
          checkNumber,
          checkOwner,
          referenceNo: String(body.referenceNo || '').trim() || null,
          notes: String(body.notes || '').trim() || null,
        },
        include: { account: { select: { name: true, accountType: true } } },
      });

      // A receipt or payment linked to a party also becomes a normal Khaata
      // payment, so it appears in that party's existing payment and ledger screens.
      if (partyId) {
        const party = await tx.party.findUnique({ where: { id: partyId }, select: { id: true, openingBalance: true, balanceType: true } });
        const latest = await tx.partyLedger.findFirst({ where: { partyId }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
        let signedBalance = new Decimal(0);
        if (latest) {
          const latestValue = new Decimal(latest.runningBalance || 0);
          signedBalance = latest.balanceType === 'PAYABLE' ? latestValue : latestValue.negated();
        } else if (party) {
          const opening = new Decimal(party.openingBalance || 0);
          signedBalance = party.balanceType === 'PAYABLE' ? opening : opening.negated();
        }
        const isPaymentMade = body.direction === 'OUT';
        const nextBalance = isPaymentMade ? signedBalance.minus(amount) : signedBalance.plus(amount);
        const paymentType = isPaymentMade ? 'PAYMENT_MADE' : 'PAYMENT_RECEIVED';
        const paymentNo = await getNextVoucherNumber(tx, 'PAY', 'payment', 'paymentNo');
        const payment = await tx.payment.create({ data: {
          paymentNo, date, partyId, paymentType, paymentMode,
          amount, accountName: account.name, referenceNo: checkNumber || String(body.referenceNo || '').trim() || null,
          notes: String(body.notes || '').trim() || `Payment from ${account.name}`, status: 'POSTED',
        } });
        await tx.partyLedger.create({ data: {
          partyId, date, voucherNo: paymentNo, voucherType: paymentType, debit: isPaymentMade ? amount : 0, credit: isPaymentMade ? 0 : amount,
          runningBalance: nextBalance.abs().toNumber(), balanceType: nextBalance.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE',
          narration: String(body.notes || '').trim() || `Payment from ${account.name} (${paymentMode})`,
          referenceId: payment.id, status: 'POSTED',
        } });
        await tx.accountingTransaction.update({ where: { id: created.id }, data: { paymentId: payment.id } });
        await recalculatePartyLedgerBalances(tx, partyId);
      }
      return created;
    });
    return NextResponse.json({ success: true, data: entry }, { status: 201 });
  } catch (error) {
    console.error('Failed to create accounting transaction:', error);
    return NextResponse.json({ success: false, error: 'Failed to save transaction.' }, { status: 500 });
  }
}
