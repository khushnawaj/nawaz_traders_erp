/** Add a posted party payment to the cash and bank ledger in the same DB transaction. */
export async function postPaymentToAccounting(tx, {
  payment,
  accountId,
  partyId,
  direction,
  personName,
  category,
  paymentMode,
  checkNumber,
  checkOwner,
  referenceNo,
  notes,
}) {
  if (!accountId) return null;
  const account = await tx.accountingAccount.findFirst({ where: { id: accountId, isActive: true } });
  if (!account) throw new Error('Choose an active cash or bank account.');

  await tx.payment.update({ where: { id: payment.id }, data: { accountName: account.name } });
  return tx.accountingTransaction.create({
    data: {
      date: payment.date,
      accountId: account.id,
      partyId: partyId || payment.partyId || null,
      paymentId: payment.id,
      direction,
      amount: payment.amount,
      category: category || 'PARTY PAYMENT',
      personName: personName || null,
      paymentMode: paymentMode || payment.paymentMode || 'CASH',
      checkNumber: checkNumber || null,
      checkOwner: checkOwner || null,
      referenceNo: referenceNo || payment.referenceNo || null,
      notes: notes || payment.notes || null,
    },
  });
}
