import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';

export async function GET(request) {
  const { errorResponse } = await requireApiAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const accounts = await prisma.accountingAccount.findMany({
      where: { isActive: true },
      include: { entries: { select: { direction: true, amount: true, status: true, chequeStatus: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return NextResponse.json({ success: true, data: accounts.map((account) => {
      const balance = account.entries.reduce((total, entry) => {
        if (entry.status !== 'POSTED' || ['PENDING', 'BOUNCED'].includes(entry.chequeStatus)) return total;
        const amount = Number(entry.amount);
        return total + (entry.direction === 'IN' ? amount : -amount);
      }, Number(account.openingBalance));
      return { ...account, balance };
    }) });
  } catch (error) {
    console.error('Failed to fetch accounting accounts:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch accounts' }, { status: 500 });
  }
}

export async function POST(request) {
  const { errorResponse } = await requireApiAuth(request);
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
    return NextResponse.json({ success: false, error: duplicate ? 'An account with this name already exists.' : 'Failed to create account.' }, { status: duplicate ? 409 : 500 });
  }
}
