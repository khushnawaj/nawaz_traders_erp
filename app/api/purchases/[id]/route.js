import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';
import { updatePurchase, recalculatePartyLedgerBalances } from '@/server/services/purchaseService';

export async function GET(request, { params }) {
  try {
    const { errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    const { id } = params;

    const purchase = await prisma.purchase.findUnique({
      where: { id },
      include: {
        party: true,
        godown: true,
        vehicle: true,
        driver: true,
        items: {
          include: {
            commodity: true,
            unit: true,
          },
        },
      },
    });

    if (!purchase) {
      return NextResponse.json(
        { success: false, error: 'Purchase record not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: purchase,
    });
  } catch (error) {
    console.error('Error fetching purchase details:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch purchase details' },
      { status: 500 }
    );
  }
}

export async function PUT(request, { params }) {
  try {
    const { errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    const { id } = params;
    const body = await request.json();

    const updated = await updatePurchase(id, body);

    return NextResponse.json({
      success: true,
      message: 'Purchase voucher updated successfully!',
      data: updated,
    });
  } catch (error) {
    console.error('Error updating purchase:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update purchase' },
      { status: 400 }
    );
  }
}

export async function PATCH(request, context) {
  return PUT(request, context);
}

export async function DELETE(request, { params }) {
  try {
    const { errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    const { id } = params;

    const purchase = await prisma.purchase.findUnique({ where: { id } });
    if (!purchase) {
      return NextResponse.json(
        { success: false, error: 'Purchase not found' },
        { status: 404 }
      );
    }

    // Transaction to remove purchase, stock movements, linked payments, and ledger references
    await prisma.$transaction(async (tx) => {
      // 1. Delete associated stock movements
      await tx.stockMovement.deleteMany({ where: { purchaseId: id } });

      // 2. Delete associated payments referencing this purchase voucher
      const linkedPayments = await tx.payment.findMany({
        where: {
          partyId: purchase.partyId,
          notes: { contains: purchase.purchaseNo },
        },
        select: { id: true },
      });
      if (linkedPayments.length > 0) {
        const paymentIds = linkedPayments.map((p) => p.id);
        await tx.accountingTransaction.updateMany({
          where: { paymentId: { in: paymentIds } },
          data: { status: 'CANCELLED', paymentId: null },
        });
        await tx.partyLedger.deleteMany({ where: { referenceId: { in: paymentIds } } });
        await tx.payment.deleteMany({ where: { id: { in: paymentIds } } });
      }

      // 3. Delete associated party ledgers referencing this purchase
      await tx.partyLedger.deleteMany({ where: { referenceId: id } });

      // 4. Delete purchase items
      await tx.purchaseItem.deleteMany({ where: { purchaseId: id } });

      // 5. Delete purchase record
      await tx.purchase.delete({ where: { id } });

      // 6. Recalculate party ledger running balances
      await recalculatePartyLedgerBalances(tx, purchase.partyId);
    });

    return NextResponse.json({
      success: true,
      message: 'Purchase voucher deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting purchase:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete purchase' },
      { status: 500 }
    );
  }
}
