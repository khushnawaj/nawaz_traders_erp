import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import Decimal from 'decimal.js';
import { requireApiAuth } from '@/lib/auth/apiAuth';
import { getNextVoucherNumber } from '@/server/services/sequenceService';
import { postPaymentToAccounting } from '@/server/services/accountingService';

export async function POST(request) {
  try {
    const { errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const { partyId, amount, paymentType, paymentMode, accountId, accountName, referenceNo, notes, date } = body;

    if (!partyId || !amount || amount <= 0) {
      return NextResponse.json(
        { success: false, error: 'Party ID and valid amount are required' },
        { status: 400 }
      );
    }

    const amtDecimal = new Decimal(amount);
    const pmtDate = date ? new Date(date) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      const pmtNo = await getNextVoucherNumber(tx, 'PAY', 'payment', 'paymentNo');

      // 1. Create Payment record
      const payment = await tx.payment.create({
        data: {
          paymentNo: pmtNo,
          date: pmtDate,
          partyId,
          paymentType: paymentType || 'PAYMENT_MADE',
          paymentMode: paymentMode || 'CASH',
          amount: amtDecimal.toNumber(),
          accountName: accountName || 'Main Cash Account',
          referenceNo: referenceNo || null,
          notes: notes || null,
          status: 'POSTED',
        },
      });

      // 2. Determine latest running balance from PartyLedger, fallback to party.openingBalance
      const [latestLedger, party] = await Promise.all([
        tx.partyLedger.findFirst({
          where: { partyId },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        }),
        tx.party.findUnique({
          where: { id: partyId },
          select: { id: true, partyCode: true, name: true, openingBalance: true, balanceType: true },
        }),
      ]);

      // Signed convention: PAYABLE = positive (+), RECEIVABLE = negative (-)
      let signedBal = new Decimal(0);
      if (latestLedger) {
        const balVal = new Decimal(latestLedger.runningBalance || 0);
        signedBal = latestLedger.balanceType === 'PAYABLE' ? balVal : balVal.negated();
      } else if (party) {
        const openVal = new Decimal(party.openingBalance || 0);
        signedBal = party.balanceType === 'PAYABLE' ? openVal : openVal.negated();
      }

      const isDebit = (paymentType || 'PAYMENT_MADE') === 'PAYMENT_MADE' || paymentType === 'ADVANCE_GIVEN';
      const nextSignedBal = isDebit ? signedBal.minus(amtDecimal) : signedBal.plus(amtDecimal);
      const newBal = nextSignedBal.abs();
      const newBalType = nextSignedBal.greaterThanOrEqualTo(0) ? 'PAYABLE' : 'RECEIVABLE';

      // 3. Insert PartyLedger entry
      await tx.partyLedger.create({
        data: {
          partyId,
          date: pmtDate,
          voucherNo: pmtNo,
          voucherType: paymentType || 'PAYMENT_MADE',
          debit: isDebit ? amtDecimal.toNumber() : 0.0,
          credit: !isDebit ? amtDecimal.toNumber() : 0.0,
          runningBalance: newBal.toNumber(),
          balanceType: newBalType,
          narration: notes || `Payment voucher ${pmtNo} (${paymentMode || 'CASH'})`,
          referenceId: payment.id,
          status: 'POSTED',
        },
      });

      if (accountId) {
        await postPaymentToAccounting(tx, {
          payment,
          accountId,
          partyId,
          direction: (paymentType || 'PAYMENT_MADE') === 'PAYMENT_RECEIVED' ? 'IN' : 'OUT',
          personName: party?.name,
          category: paymentType || 'PAYMENT_MADE',
          paymentMode: paymentMode || 'CASH',
          checkNumber: (paymentMode || 'CASH') === 'CHEQUE' ? referenceNo : null,
          checkOwner: (paymentMode || 'CASH') === 'CHEQUE' ? party?.name : null,
          referenceNo,
          notes,
        });
      }

      return payment;
    });

    return NextResponse.json({
      success: true,
      message: 'Payment recorded successfully',
      data: result,
    }, { status: 201 });
  } catch (error) {
    console.error('Error recording payment:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to record payment' },
      { status: 500 }
    );
  }
}
