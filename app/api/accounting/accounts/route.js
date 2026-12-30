import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';

const ACCOUNTING_ROLES = ['OWNER', 'CO_OWNER', 'ADMIN', 'ACCOUNTANT'];

export async function GET(request) {
  const { errorResponse } = await requireApiAuth(request, ACCOUNTING_ROLES);
  if (errorResponse) return errorResponse;

  try {
    const [accounts, totals] = await Promise.all([
      prisma.accountingAccount.findMany({
        where: { isActive: true },
        include: { _count: { select: { entries: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.accountingTransaction.groupBy({
        by: ['accountId', 'direction'],
        where: { status: 'POSTED', account: { isActive: true } },
        _sum: { amount: true },
      }),
    ]);
    return NextResponse.json({ success: true, data: accounts.map((account) => {
      const balance = totals.filter((item) => item.accountId === account.id).reduce((total, item) => {
        const amount = Number(item._sum.amount || 0);
        return total + (item.direction === 'IN' ? amount : -amount);
      }, Number(account.openingBalance));
      return { ...account, balance: Math.round(balance * 100) / 100 };
    }) });
  } catch (error) {
    console.error('Failed to fetch accounting accounts:', error);
    const schemaMissing = ['P2021', 'P2022'].includes(error.code);
    const connectionIssue = ['P1001', 'P1002', 'P1017'].includes(error.code);
    return NextResponse.json({
      success: false,
      error: schemaMissing
        ? 'Accounting database schema is not up to date. Apply the accounting schema before using this page.'
        : connectionIssue
        ? 'Could not connect to the configured database. Check the database connection and try again.'
        : 'Failed to fetch accounts',
      ...(process.env.NODE_ENV === 'development' ? { code: error.code || 'UNKNOWN' } : {}),
    }, { status: 500 });
  }
}

export async function POST(request) {
  const { errorResponse } = await requireApiAuth(request, ACCOUNTING_ROLES);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const name = String(body.name || '').trim();
    const accountType = String(body.accountType || '').toUpperCase();
    const openingBalance = Number(body.openingBalance || 0);
    if (!name || !['CASH', 'BANK'].includes(accountType) || !Number.isFinite(openingBalance)) {
      return NextResponse.json({ success: false, error: 'Enter an account name, account type, and valid opening balance.' }, { status: 400 });
    }
    const account = await prisma.accountingAccount.create({ data: { name, accountType, openingBalance } });
    return NextResponse.json({ success: true, data: { ...account, balance: Number(account.openingBalance) } }, { status: 201 });
  } catch (error) {
    const duplicate = error.code === 'P2002';
    const schemaMissing = ['P2021', 'P2022'].includes(error.code);
    const connectionIssue = ['P1001', 'P1002', 'P1017'].includes(error.code);
    return NextResponse.json({
      success: false,
      error: duplicate
        ? 'An account with this name already exists.'
        : schemaMissing
        ? 'Accounting database schema is not up to date. Apply the accounting schema before using this page.'
        : connectionIssue
        ? 'Could not connect to the configured database. Check the database connection and try again.'
        : 'Failed to create account.',
      ...(process.env.NODE_ENV === 'development' ? { code: error.code || 'UNKNOWN' } : {}),
    }, { status: duplicate ? 409 : 500 });
  }
}
