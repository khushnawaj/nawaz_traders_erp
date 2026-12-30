import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';
import Decimal from 'decimal.js';
import { getNextVoucherNumber } from '@/server/services/sequenceService';
import { randomUUID } from 'crypto';
import { recalculatePartyLedgerBalances } from '@/server/services/purchaseService';
import { businessDate, businessDayStart, shiftBusinessDate } from '@/lib/accountingDates';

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
    const fromDate = from ? businessDayStart(from) : null;
    const toDate = to ? businessDayStart(to) : null;
    if ((from && !fromDate) || (to && !toDate) || (fromDate && toDate && fromDate > toDate)) {
      return NextResponse.json({ success: false, error: 'Choose a valid date range.' }, { status: 400 });
    }

    const date = {};
    if (fromDate) date.gte = fromDate;
    if (toDate) date.lt = businessDayStart(shiftBusinessDate(to, 1));
    const scope = {
      status: 'POSTED',
      ...(accountId ? { accountId } : {}),
      ...(transferGroupId ? { transferGroupId } : {}),
    };
    const periodWhere = { ...scope, ...(Object.keys(date).length ? { date } : {}) };
    const search = (searchParams.get('search') || '').trim();
    const direction = searchParams.get('direction');
    const mode = searchParams.get('mode');
    const contains = { contains: search, mode: 'insensitive' };
    const filteredWhere = {
      ...periodWhere,
      ...(direction ? { direction } : {}),
      ...(mode ? { paymentMode: mode } : {}),
      ...(search ? { OR: [
        { personName: contains }, { category: contains }, { notes: contains },
        { checkNumber: contains }, { checkOwner: contains }, { referenceNo: contains },
        { party: { name: contains } }, { account: { name: contains } },
      ] } : {}),
    };
    const pageSize = 50;
    const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
    const all = searchParams.get('all') === 'true';
    const [accounts, priorGroups, movements, rows, count] = await Promise.all([
      prisma.accountingAccount.findMany({
        where: accountId ? { id: accountId } : {},
        select: { openingBalance: true },
      }),
      fromDate ? prisma.accountingTransaction.groupBy({
        by: ['direction'], where: { ...scope, date: { lt: fromDate } }, _sum: { amount: true },
      }) : Promise.resolve([]),
      prisma.accountingTransaction.findMany({
        where: periodWhere,
        select: { id: true, date: true, direction: true, amount: true, paymentMode: true },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      prisma.accountingTransaction.findMany({
        where: filteredWhere,
        include: { account: { select: { name: true, accountType: true } }, party: { select: { name: true } }, payment: { select: { id: true } } },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        ...(all ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
      }),
      prisma.accountingTransaction.count({ where: filteredWhere }),
    ]);

    const netGroups = (groups) => groups.reduce((sum, group) => {
      const amount = new Decimal(group._sum.amount || 0);
      return group.direction === 'IN' ? sum.plus(amount) : sum.minus(amount);
    }, new Decimal(0));
    const opening = accounts.reduce((sum, account) => sum.plus(account.openingBalance || 0), new Decimal(0)).plus(netGroups(priorGroups));
    let running = opening;
    let totalIn = new Decimal(0);
    let totalOut = new Decimal(0);
    const daily = new Map();
    const balances = new Map();
    for (const movement of movements) {
      const amount = new Decimal(movement.amount);
      const dayKey = businessDate(movement.date);
      if (!daily.has(dayKey)) daily.set(dayKey, {
        date: dayKey, openingBalance: running.toNumber(), totalIn: 0, totalOut: 0, creditedByMethod: {}, closingBalance: running.toNumber(),
      });
      const day = daily.get(dayKey);
      if (movement.direction === 'IN') {
        totalIn = totalIn.plus(amount);
        running = running.plus(amount);
        day.totalIn = new Decimal(day.totalIn).plus(amount).toNumber();
        const mode = movement.paymentMode || 'OTHER';
        day.creditedByMethod[mode] = new Decimal(day.creditedByMethod[mode] || 0).plus(amount).toNumber();
      } else {
        totalOut = totalOut.plus(amount);
        running = running.minus(amount);
        day.totalOut = new Decimal(day.totalOut).plus(amount).toNumber();
      }
      day.closingBalance = running.toNumber();
      balances.set(movement.id, running.toNumber());
    }

    // Every movement contributes even when the register is filtered.
    const entries = rows.map((entry) => ({ ...entry, runningBalance: balances.get(entry.id) }));

    return NextResponse.json({
      success: true, data: entries,
      summary: { openingBalance: opening.toNumber(), totalIn: totalIn.toNumber(), totalOut: totalOut.toNumber(), closingBalance: running.toNumber() },
      pagination: { page, pageSize, total: count, pages: Math.max(1, Math.ceil(count / pageSize)) },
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
    }, { maxWait: 10000, timeout: 30000 });
    return NextResponse.json({ success: true, data: entry }, { status: 201 });
  } catch (error) {
    console.error('Failed to create accounting transaction:', error);
    return NextResponse.json({ success: false, error: 'Failed to save transaction.' }, { status: 500 });
  }
}
