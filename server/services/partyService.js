import { prisma } from '@/lib/db/prisma';
import Decimal from 'decimal.js';

/**
 * Get summary metrics for parties (Total Receivables, Total Payables, Active Farmers, Rice Mills)
 */
export async function getPartySummaryStats({ role = '' } = {}) {
  const parties = await prisma.party.findMany({
    where: { status: 'ACTIVE', ...(role && role !== 'ALL' ? { roles: { has: role } } : {}) },
    select: {
      id: true,
      openingBalance: true,
      balanceType: true,
      roles: true,
      ledgerEntries: {
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { runningBalance: true, balanceType: true },
      },
    },
  });

  let totalReceivables = new Decimal(0);
  let totalPayables = new Decimal(0);
  let farmerCount = 0;
  let riceMillCount = 0;

  for (const p of parties) {
    const latest = p.ledgerEntries?.[0];
    const bal = new Decimal(latest ? latest.runningBalance : p.openingBalance || 0);
    const balType = latest ? latest.balanceType : p.balanceType;

    if (balType === 'RECEIVABLE') {
      totalReceivables = totalReceivables.plus(bal);
    } else {
      totalPayables = totalPayables.plus(bal);
    }

    if (p.roles?.includes('FARMER')) farmerCount++;
    if (p.roles?.includes('RICE_MILL')) riceMillCount++;
  }

  return {
    totalReceivables: totalReceivables.toString(),
    totalPayables: totalPayables.toString(),
    farmerCount,
    riceMillCount,
    totalParties: parties.length,
  };
}

/**
 * Get paginated & filtered list of parties with live current balances
 */
export async function getAllParties({ search = '', role = '', status = 'ACTIVE' } = {}) {
  const where = {
    status: status ? status : undefined,
  };

  if (role && role !== 'ALL') {
    where.roles = {
      has: role,
    };
  }

  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { partyCode: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search, mode: 'insensitive' } },
      { address: { contains: search, mode: 'insensitive' } },
      { city: { contains: search, mode: 'insensitive' } },
    ];
  }

  const parties = await prisma.party.findMany({
    where,
    include: {
      ledgerEntries: {
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { runningBalance: true, balanceType: true },
      },
      purchases: {
        where: { status: 'POSTED' },
        select: {
          id: true,
          purchaseNo: true,
          netAmount: true,
          date: true,
          items: {
            select: {
              displayQuantity: true,
              netWeightKg: true,
              amount: true,
              commodity: {
                select: { name: true, localName: true, code: true },
              },
              unit: {
                select: { code: true },
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return parties.map((p) => {
    const latest = p.ledgerEntries?.[0];
    const purchases = p.purchases || [];

    // Calculate total procurement amount across all purchases & grains
    let totalPurchasedAmount = 0;
    let totalPurchasedWeight = 0;
    const grainMap = {}; // commodityName -> { name, qty, unit, amount }

    purchases.forEach((pur) => {
      totalPurchasedAmount += parseFloat(pur.netAmount || 0);

      (pur.items || []).forEach((item) => {
        const commName = item.commodity?.localName || item.commodity?.name || 'Crop';
        const unitCode = item.unit?.code || 'QTL';
        const weight = parseFloat(item.displayQuantity || 0);
        const amt = parseFloat(item.amount || 0);
        totalPurchasedWeight += weight;

        if (!grainMap[commName]) {
          grainMap[commName] = {
            name: commName,
            qty: 0,
            unit: unitCode,
            amount: 0,
          };
        }
        grainMap[commName].qty += weight;
        grainMap[commName].amount += amt;
      });
    });

    const grainsSummary = Object.values(grainMap);

    return {
      ...p,
      currentBalance: latest ? parseFloat(latest.runningBalance) : parseFloat(p.openingBalance || 0),
      currentBalanceType: latest ? latest.balanceType : p.balanceType,
      totalPurchasedAmount,
      totalPurchasedWeight,
      totalPurchasesCount: purchases.length,
      grainsSummary,
    };
  });
}

/**
 * Generate Next Unique Party Code (PRT-0001)
 */
async function generatePartyCode() {
  const count = await prisma.party.count();
  const nextNum = (count + 1).toString().padStart(4, '0');
  return `PRT-${nextNum}`;
}

/**
 * Create a new party and automatically insert Opening Balance into PartyLedger if > 0
 */
export async function createParty(data) {
  const partyCode = await generatePartyCode();

  const openingBal = new Decimal(data.openingBalance || 0);

  const newParty = await prisma.$transaction(async (tx) => {
    const party = await tx.party.create({
      data: {
        partyCode,
        name: data.name,
        phone: data.phone || null,
        alternatePhone: data.alternatePhone || null,
        address: data.address || null,
        city: data.city || null,
        state: data.state || null,
        roles: data.roles,
        openingBalance: openingBal.toNumber(),
        balanceType: data.balanceType || 'RECEIVABLE',
        notes: data.notes || null,
        status: data.status || 'ACTIVE',
        avatarUrl: data.avatarUrl || null,
        aadhaarNo: data.aadhaarNo || null,
        aadhaarDocUrl: data.aadhaarDocUrl || null,
        bankName: data.bankName || null,
        accountNo: data.accountNo || null,
        ifscCode: data.ifscCode || null,
        bankDocUrl: data.bankDocUrl || null,
        khatauniDocUrl: data.khatauniDocUrl || null,
      },
    });

    // If opening balance > 0, create initial ledger voucher entry
    if (!openingBal.isZero()) {
      const isReceivable = data.balanceType === 'RECEIVABLE';
      await tx.partyLedger.create({
        data: {
          partyId: party.id,
          voucherNo: `OPB-${party.partyCode}`,
          voucherType: 'OPENING_BALANCE',
          debit: isReceivable ? openingBal.toNumber() : 0.0,
          credit: !isReceivable ? openingBal.toNumber() : 0.0,
          runningBalance: openingBal.toNumber(),
          balanceType: data.balanceType,
          narration: 'Opening balance initialized',
        },
      });
    }

    return party;
  });

  return newParty;
}

/**
 * Get comprehensive tabbed Party Profile by ID
 */
export async function getPartyProfileById(id) {
  if (!id || typeof id !== 'string') return null;

  const party = await prisma.party.findUnique({
    where: { id },
    include: {
      _count: { select: { ledgerEntries: true, purchases: true, sales: true, payments: true } },
      ledgerEntries: {
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      },
      purchases: {
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 50,
        include: {
          godown: { select: { id: true, name: true } },
          items: {
            include: {
              commodity: { select: { id: true, name: true, localName: true } },
              unit: { select: { id: true, code: true } },
            },
          },
        },
      },
      sales: {
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 50,
        include: {
          godown: { select: { id: true, name: true } },
          items: {
            include: {
              commodity: { select: { id: true, name: true, localName: true } },
              unit: { select: { id: true, code: true } },
            },
          },
        },
      },
      payments: {
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 50,
        include: { accountingEntry: { select: { category: true } } },
      },
    },
  });

  if (!party) return null;

  const latestLedger = party.ledgerEntries?.[0];
  return {
    ...party,
    currentBalance: latestLedger ? parseFloat(latestLedger.runningBalance) : parseFloat(party.openingBalance || 0),
    currentBalanceType: latestLedger ? latestLedger.balanceType : party.balanceType,
  };
}
