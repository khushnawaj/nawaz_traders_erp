import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getPartySummaryStats } from '@/server/services/partyService';
import { requireApiAuth } from '@/lib/auth/apiAuth';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const { errorResponse } = await requireApiAuth(req);
    if (errorResponse) return errorResponse;

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    // 1. Today's Purchases (excluding CANCELLED)
    const todayPurchases = await prisma.purchase.aggregate({
      where: {
        date: { gte: todayStart, lte: todayEnd },
        status: { not: 'CANCELLED' },
      },
      _sum: {
        netAmount: true,
      },
      _count: { id: true },
    });

    const todayPurchaseItems = await prisma.purchaseItem.aggregate({
      where: {
        purchase: {
          date: { gte: todayStart, lte: todayEnd },
          status: { not: 'CANCELLED' },
        },
      },
      _sum: {
        netWeightKg: true,
      },
    });

    // 2. Today's Sales (excluding CANCELLED)
    const todaySales = await prisma.sale.aggregate({
      where: {
        date: { gte: todayStart, lte: todayEnd },
        status: { not: 'CANCELLED' },
      },
      _sum: {
        netAmount: true,
      },
      _count: { id: true },
    });

    const todaySaleItems = await prisma.saleItem.aggregate({
      where: {
        sale: {
          date: { gte: todayStart, lte: todayEnd },
          status: { not: 'CANCELLED' },
        },
      },
      _sum: {
        netWeightKg: true,
      },
    });

    // 3. Receivables & Payables from Party stats service (live running balances)
    const partyStats = await getPartySummaryStats();

    // 4. Pending Salary Advances
    const pendingAdvances = await prisma.advanceRequest.count({
      where: { status: 'PENDING' },
    });

    // 5. Asset counts
    const warehouseCount = await prisma.godown.count({ where: { status: 'ACTIVE' } });
    const vehicleCount = await prisma.vehicle.count({ where: { status: 'ACTIVE' } });
    const staffCount = await prisma.employee.count({ where: { status: 'ACTIVE' } });

    // Canonical Quintal conversion: 1 Quintal = 100 KG
    const purchasesTodayKg = parseFloat(todayPurchaseItems._sum.netWeightKg || 0);
    const purchasesTodayQuintal = Math.round((purchasesTodayKg / 100) * 100) / 100;

    const salesTodayKg = parseFloat(todaySaleItems._sum.netWeightKg || 0);
    const salesTodayQuintal = Math.round((salesTodayKg / 100) * 100) / 100;

    return NextResponse.json({
      success: true,
      stats: {
        purchasesTodayAmount: parseFloat(todayPurchases._sum.netAmount || 0),
        purchasesTodayQuintal,
        purchasesTodayCount: todayPurchases._count.id || 0,
        salesTodayAmount: parseFloat(todaySales._sum.netAmount || 0),
        salesTodayQuintal,
        salesTodayCount: todaySales._count.id || 0,
        totalReceivables: parseFloat(partyStats.totalReceivables || 0),
        totalPayables: parseFloat(partyStats.totalPayables || 0),
        pendingAdvances,
        warehouseCount,
        vehicleCount,
        staffCount,
      },
    });
  } catch (error) {
    console.error('Error fetching dashboard stats:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to compute dashboard metrics' },
      { status: 500 }
    );
  }
}
