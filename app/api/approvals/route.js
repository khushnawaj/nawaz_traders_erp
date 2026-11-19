import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';

export async function GET(request) {
  try {
    const { session, errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    if (!['OWNER', 'CO_OWNER', 'ADMIN'].includes(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Insufficient privileges to view approvals.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    const where = {};
    if (status && status !== 'ALL') {
      where.status = status;
    }

    // Co-Owners can view requests they submitted or all pending requests
    const approvals = await prisma.approvalRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const pendingCount = await prisma.approvalRequest.count({
      where: { status: 'PENDING' },
    });

    return NextResponse.json({
      success: true,
      data: approvals,
      pendingCount,
    });
  } catch (error) {
    console.error('Error fetching approval requests:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch approval requests' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { session, errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    if (!['OWNER', 'CO_OWNER', 'ADMIN', 'MANAGER'].includes(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You cannot submit approval requests.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { actionType, title, description, payload } = body;

    if (!actionType || !title || !payload) {
      return NextResponse.json(
        { success: false, error: 'Missing required approval fields (actionType, title, payload)' },
        { status: 400 }
      );
    }

    const newApproval = await prisma.approvalRequest.create({
      data: {
        actionType,
        title,
        description: description || null,
        payload,
        requestedBy: session.userId || session.username || 'co-owner',
        requesterName: session.fullName || session.username || 'Co-Owner',
        status: 'PENDING',
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Approval request submitted to Owner for confirmation',
      data: newApproval,
    });
  } catch (error) {
    console.error('Error creating approval request:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create approval request' },
      { status: 500 }
    );
  }
}
