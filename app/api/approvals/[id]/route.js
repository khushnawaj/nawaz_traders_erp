import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';

export async function PATCH(request, context) {
  try {
    const { session, errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    // Only OWNER and ADMIN can review/approve requests
    if (!['OWNER', 'ADMIN'].includes(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only the Owner can approve or reject major governance decisions.' },
        { status: 403 }
      );
    }

    const params = await context?.params;
    const id = params?.id;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Approval Request ID is required' },
        { status: 400 }
      );
    }

    const approval = await prisma.approvalRequest.findUnique({
      where: { id },
    });

    if (!approval) {
      return NextResponse.json(
        { success: false, error: 'Approval request not found' },
        { status: 404 }
      );
    }

    if (approval.status !== 'PENDING') {
      return NextResponse.json(
        { success: false, error: `This request has already been ${approval.status.toLowerCase()}.` },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { status, reviewNotes } = body;

    if (!['APPROVED', 'REJECTED'].includes(status)) {
      return NextResponse.json(
        { success: false, error: 'Invalid status. Must be APPROVED or REJECTED.' },
        { status: 400 }
      );
    }

    let executionResult = null;

    // If APPROVED, execute the underlying action
    if (status === 'APPROVED') {
      const payload = typeof approval.payload === 'string' ? JSON.parse(approval.payload) : approval.payload;

      if (approval.actionType === 'EMPLOYEE_DELETE') {
        const empId = payload.employeeId;
        if (empId) {
          try {
            await prisma.employee.delete({
              where: { id: empId },
            });
            executionResult = `Employee profile ${payload.employeeName || empId} successfully terminated and removed.`;
          } catch (err) {
            console.error('Failed to execute employee deletion:', err);
            return NextResponse.json(
              { success: false, error: `Approved, but execution failed: ${err.message}` },
              { status: 500 }
            );
          }
        }
      } else if (approval.actionType === 'SALARY_CHANGE') {
        const empId = payload.employeeId;
        const newSalary = parseFloat(payload.newSalary);
        if (empId && !isNaN(newSalary)) {
          try {
            await prisma.employee.update({
              where: { id: empId },
              data: {
                baseSalary: newSalary,
                salaryType: payload.salaryType || undefined,
              },
            });
            executionResult = `Salary for ${payload.employeeName || empId} updated to ₹${newSalary}.`;
          } catch (err) {
            console.error('Failed to execute salary change:', err);
            return NextResponse.json(
              { success: false, error: `Approved, but salary update failed: ${err.message}` },
              { status: 500 }
            );
          }
        }
      }
    }

    const updatedApproval = await prisma.approvalRequest.update({
      where: { id },
      data: {
        status,
        reviewedBy: session.fullName || session.username || 'Owner',
        reviewNotes: reviewNotes || (status === 'APPROVED' ? 'Approved by Owner' : 'Rejected by Owner'),
      },
    });

    return NextResponse.json({
      success: true,
      message: status === 'APPROVED'
        ? `Request approved and executed: ${executionResult || approval.title}`
        : `Request rejected: ${approval.title}`,
      data: updatedApproval,
      executionResult,
    });
  } catch (error) {
    console.error('Error processing approval request:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to process approval request' },
      { status: 500 }
    );
  }
}
