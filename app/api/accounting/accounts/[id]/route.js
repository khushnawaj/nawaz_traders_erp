import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';

const ACCOUNTING_ROLES = ['OWNER', 'CO_OWNER', 'ADMIN', 'ACCOUNTANT'];

export async function PUT(request, { params }) {
  const { errorResponse } = await requireApiAuth(request, ACCOUNTING_ROLES);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const body = await request.json();
    const name = String(body.name || '').trim();
    const accountType = String(body.accountType || '').toUpperCase();
    const openingBalance = Number(body.openingBalance || 0);
    if (!name || !['CASH', 'BANK'].includes(accountType) || !Number.isFinite(openingBalance)) {
      return NextResponse.json({ success: false, error: 'Enter a valid name, account type, and opening balance.' }, { status: 400 });
    }

    const account = await prisma.$transaction(async (tx) => {
      const existing = await tx.accountingAccount.findUnique({ where: { id } });
      if (!existing || !existing.isActive) throw new Error('Account not found.');
      const entryCount = await tx.accountingTransaction.count({ where: { accountId: id } });
      if (entryCount > 0 && accountType !== existing.accountType) {
        throw new Error('Account type cannot be changed after transactions have been recorded.');
      }
      const updated = await tx.accountingAccount.update({ where: { id }, data: { name, accountType, openingBalance } });
      if (name !== existing.name) {
        const linkedEntries = await tx.accountingTransaction.findMany({ where: { accountId: id, paymentId: { not: null } }, select: { paymentId: true } });
        const paymentIds = linkedEntries.map((entry) => entry.paymentId);
        if (paymentIds.length) await tx.payment.updateMany({ where: { id: { in: paymentIds } }, data: { accountName: name } });
      }
      return updated;
    });
    return NextResponse.json({ success: true, data: account, message: 'Account updated.' });
  } catch (error) {
    const duplicate = error.code === 'P2002';
    return NextResponse.json({ success: false, error: duplicate ? 'An account with this name already exists.' : error.message || 'Could not update account.' }, { status: duplicate ? 409 : 400 });
  }
}

export async function DELETE(request, { params }) {
  const { errorResponse } = await requireApiAuth(request, ACCOUNTING_ROLES);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const result = await prisma.$transaction(async (tx) => {
      const account = await tx.accountingAccount.findUnique({ where: { id } });
      if (!account || !account.isActive) throw new Error('Account not found.');
      const entryCount = await tx.accountingTransaction.count({ where: { accountId: id } });
      if (entryCount > 0) {
        await tx.accountingAccount.update({ where: { id }, data: { isActive: false } });
        return { archived: true };
      }
      await tx.accountingAccount.delete({ where: { id } });
      return { archived: false };
    });
    return NextResponse.json({ success: true, message: result.archived ? 'Account archived. Past transactions are preserved.' : 'Account deleted.' });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message || 'Could not delete account.' }, { status: 400 });
  }
}
