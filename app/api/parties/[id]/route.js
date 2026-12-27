import { NextResponse } from 'next/server';
import { getPartyProfileById } from '@/server/services/partyService';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';

export async function GET(request, context) {
  try {
    const params = await context?.params;
    const id = params?.id;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Party ID is missing' },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const section = searchParams.get('section');
    if (section) {
      const skip = Math.max(0, Number.parseInt(searchParams.get('skip') || '0', 10) || 0);
      const take = 50;
      let entries;
      let total;
      if (section === 'ledger') {
        [entries, total] = await Promise.all([
          prisma.partyLedger.findMany({ where: { partyId: id }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip, take }),
          prisma.partyLedger.count({ where: { partyId: id } }),
        ]);
      } else if (section === 'purchases') {
        const from = searchParams.get('from');
        const to = searchParams.get('to');
        const purchaseWhere = { partyId: id };
        if (from || to) {
          purchaseWhere.date = {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lt: new Date(to) } : {}),
          };
        }
        [entries, total] = await Promise.all([
          prisma.purchase.findMany({
            where: purchaseWhere, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip, take,
            include: {
              godown: { select: { id: true, name: true } },
              items: { include: { commodity: { select: { id: true, name: true, localName: true } }, unit: { select: { id: true, code: true } } } },
            },
          }),
          prisma.purchase.count({ where: purchaseWhere }),
        ]);
      } else if (section === 'payments') {
        [entries, total] = await Promise.all([
          prisma.payment.findMany({ where: { partyId: id }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip, take, include: { accountingEntry: { select: { category: true } } } }),
          prisma.payment.count({ where: { partyId: id } }),
        ]);
      } else {
        return NextResponse.json({ success: false, error: 'Unknown profile section' }, { status: 400 });
      }
      return NextResponse.json({ success: true, data: { entries, total, hasMore: skip + entries.length < total } });
    }

    const party = await getPartyProfileById(id);

    if (!party) {
      return NextResponse.json(
        { success: false, error: 'Party not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: party,
    });
  } catch (error) {
    console.error('Error fetching party profile:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch party profile' },
      { status: 500 }
    );
  }
}

export async function PUT(request, context) {
  try {
    const params = await context?.params;
    const id = params?.id;
    const body = await request.json();

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Party ID is missing' },
        { status: 400 }
      );
    }

    const updatedParty = await prisma.party.update({
      where: { id },
      data: {
        name: body.name,
        phone: body.phone,
        alternatePhone: body.alternatePhone,
        address: body.address,
        city: body.city,
        state: body.state,
        notes: body.notes,
        avatarUrl: body.avatarUrl,
        aadhaarNo: body.aadhaarNo,
        aadhaarDocUrl: body.aadhaarDocUrl,
        bankName: body.bankName,
        accountNo: body.accountNo,
        ifscCode: body.ifscCode,
        bankDocUrl: body.bankDocUrl,
        khatauniDocUrl: body.khatauniDocUrl,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Party updated successfully!',
      data: updatedParty,
    });
  } catch (error) {
    console.error('Error updating party:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update party' },
      { status: 500 }
    );
  }
}

export async function DELETE(request, context) {
  try {
    const { errorResponse } = await requireApiAuth(request, ['OWNER', 'CO_OWNER', 'ADMIN']);
    if (errorResponse) return errorResponse;

    const params = await context?.params;
    const id = params?.id;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Party ID is missing' },
        { status: 400 }
      );
    }

    const party = await prisma.party.findUnique({ where: { id }, select: { id: true } });
    if (!party) {
      return NextResponse.json({ success: false, error: 'Party not found' }, { status: 404 });
    }

    await prisma.$transaction([
      prisma.party.update({ where: { id }, data: { status: 'INACTIVE' } }),
      prisma.user.updateMany({ where: { partyId: id }, data: { status: 'INACTIVE' } }),
    ]);

    return NextResponse.json({
      success: true,
      message: 'Party removed from the active directory. Transaction history was preserved.',
    });
  } catch (error) {
    console.error('Error deleting party:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete party' },
      { status: 500 }
    );
  }
}
