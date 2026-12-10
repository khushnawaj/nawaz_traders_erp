import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/apiAuth';
import { settlePurchasePayment } from '@/server/services/purchaseService';

/**
 * POST /api/purchases/[id]/pay — Record payment against an UNPAID or PARTIAL purchase voucher.
 */
export async function POST(request, { params }) {
  try {
    const { errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    const { id } = params;
    const body = await request.json().catch(() => ({}));

    const result = await settlePurchasePayment(id, body);

    return NextResponse.json({
      success: true,
      message: result.purchase.paymentStatus === 'PAID'
        ? `Voucher ${result.purchase.purchaseNo} marked as PAID!`
        : `Payment recorded for ${result.purchase.purchaseNo} (Status: PARTIAL)`,
      data: result,
    });
  } catch (error) {
    console.error('Error settling purchase payment:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to record purchase payment' },
      { status: 400 }
    );
  }
}
