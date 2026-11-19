const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function cleanPrefilledData() {
  console.log('====================================================');
  console.log('🌾 Nawaz Traders ERP — Server Data Cleaner');
  console.log('====================================================\n');

  try {
    // 1. Check for existing OWNER user(s)
    const ownerUsers = await prisma.user.findMany({
      where: {
        OR: [
          { role: 'OWNER' },
          { username: 'owner' },
        ],
      },
    });

    if (ownerUsers.length === 0) {
      console.log('⚠️ No existing OWNER account found in database.');
      console.log('👑 Creating default Owner account so you are not locked out...');
      const defaultHash = await bcrypt.hash('owner123', 10);
      const newOwner = await prisma.user.create({
        data: {
          username: 'owner',
          email: 'owner@nawaztraders.com',
          passwordHash: defaultHash,
          fullName: 'Nawaz Traders Owner',
          role: 'OWNER',
          status: 'ACTIVE',
        },
      });
      console.log(`✅ Created default Owner user: "${newOwner.username}" (password: owner123)`);
    } else {
      console.log(`🔒 Found ${ownerUsers.length} OWNER account(s) that will be safely PRESERVED:`);
      ownerUsers.forEach((u) => console.log(`   - Username: "${u.username}" | Role: ${u.role} | Email: ${u.email || 'N/A'}`));
    }

    console.log('\n⏳ Beginning clean-up in an atomic transaction...');

    // Execute atomic cleanup transaction
    await prisma.$transaction(async (tx) => {
      // Step A: Unlink any linked employee or party from preserved owner account(s)
      await tx.user.updateMany({
        where: {
          OR: [
            { role: 'OWNER' },
            { username: 'owner' },
          ],
        },
        data: {
          employeeId: null,
          partyId: null,
        },
      });
      console.log('  1/7: Unlinked external references from OWNER account(s)');

      // Step B: Delete all non-owner users (Admin, Driver, Accountant, etc.)
      const deletedNonOwners = await tx.user.deleteMany({
        where: {
          AND: [
            { role: { not: 'OWNER' } },
            { username: { not: 'owner' } },
          ],
        },
      });
      console.log(`  2/7: Deleted ${deletedNonOwners.count} non-owner user(s)`);

      // Step C: Delete Audit Logs
      await tx.auditLog.deleteMany({});
      console.log('  3/7: Cleared audit logs & activity records');

      // Step D: Delete Kirana Retail & Purchases
      await tx.kiranaPurchaseItem.deleteMany({});
      await tx.kiranaPurchase.deleteMany({});
      await tx.kiranaSaleItem.deleteMany({});
      await tx.kiranaSale.deleteMany({});
      await tx.kiranaProduct.deleteMany({});
      console.log('  4/7: Cleared Kirana products, sales, and retail purchase invoices');

      // Step E: Delete Grain Operations, Ledgers, Trips & Expenses
      await tx.stockMovement.deleteMany({});
      await tx.payment.deleteMany({});
      await tx.saleItem.deleteMany({});
      await tx.sale.deleteMany({});
      await tx.purchaseItem.deleteMany({});
      await tx.purchase.deleteMany({});
      await tx.trip.deleteMany({});
      await tx.fuelExpense.deleteMany({});
      await tx.vehicleExpense.deleteMany({});
      await tx.advanceRequest.deleteMany({});
      await tx.attendance.deleteMany({});
      await tx.employeeLedger.deleteMany({});
      await tx.partyLedger.deleteMany({});
      await tx.investorTransaction.deleteMany({});
      await tx.investor.deleteMany({});
      await tx.complianceLicense.deleteMany({});
      await tx.notification.deleteMany({});
      await tx.fiscalPeriod.deleteMany({});
      console.log('  5/7: Cleared trading vouchers, ledgers, trips, attendance, and expenses');

      // Step F: Delete Preloaded Master Entities (Employees, Vehicles, Godowns, Parties)
      await tx.employee.deleteMany({});
      await tx.vehicle.deleteMany({});
      await tx.godown.deleteMany({});
      await tx.party.deleteMany({});
      console.log('  6/7: Cleared demo parties, employees, vehicles, and godowns');

      // Step G: Commodities (Optional flag check: check if --keep-commodities was passed)
      const keepCommodities = process.argv.includes('--keep-commodities');
      if (!keepCommodities) {
        await tx.commodity.deleteMany({});
        console.log('  7/7: Cleared demo commodities (pass --keep-commodities to retain)');
      } else {
        console.log('  7/7: Retained commodities (--keep-commodities specified)');
      }

      // Check whether to wipe base units (pass --wipe-units)
      const wipeUnits = process.argv.includes('--wipe-units');
      if (wipeUnits) {
        await tx.unit.deleteMany({});
        console.log('  ℹ️ Standard units erased (--wipe-units specified)');
      } else {
        console.log('  ℹ️ Standard measurement units (KG, Quintal, Tonne) retained');
      }
    }, {
      maxWait: 20000,
      timeout: 60000,
    });

    console.log('\n====================================================');
    console.log('🎉 SUCCESS: All prefilled data has been erased!');
    console.log('👑 Only the OWNER account remains.');
    console.log('You can now log in and enter your live business data.');
    console.log('====================================================\n');
  } catch (error) {
    console.error('\n❌ Cleanup failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

cleanPrefilledData();
