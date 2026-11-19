import { NextResponse } from 'next/server';
import { getEmployeeProfileById } from '@/server/services/employeeService';
import { prisma } from '@/lib/db/prisma';
import { requireApiAuth } from '@/lib/auth/apiAuth';

export async function GET(request, context) {
  try {
    const params = await context?.params;
    const id = params?.id;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Employee ID is missing' },
        { status: 400 }
      );
    }

    const employee = await getEmployeeProfileById(id);

    if (!employee) {
      return NextResponse.json(
        { success: false, error: 'Employee not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: employee,
    });
  } catch (error) {
    console.error('Error fetching employee profile:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch employee profile' },
      { status: 500 }
    );
  }
}

export async function PUT(request, context) {
  try {
    const { session, errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    const params = await context?.params;
    const id = params?.id;
    const body = await request.json();

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Employee ID is missing' },
        { status: 400 }
      );
    }

    const existingEmployee = await prisma.employee.findUnique({ where: { id } });
    if (!existingEmployee) {
      return NextResponse.json(
        { success: false, error: 'Employee not found' },
        { status: 404 }
      );
    }

    const isCoOwner = session?.role === 'CO_OWNER';
    const newSalary = body.baseSalary !== undefined && body.baseSalary !== '' ? parseFloat(body.baseSalary) : undefined;
    const oldSalary = parseFloat(existingEmployee.baseSalary) || 0;
    const isSalaryChanged = newSalary !== undefined && !isNaN(newSalary) && newSalary !== oldSalary;

    let approvalSubmitted = false;

    if (isCoOwner && isSalaryChanged) {
      await prisma.approvalRequest.create({
        data: {
          actionType: 'SALARY_CHANGE',
          title: `Salary adjustment for ${existingEmployee.fullName} (${existingEmployee.employeeCode})`,
          description: `Co-Owner ${session.fullName || session.username} requested to adjust base salary from ₹${oldSalary} to ₹${newSalary} (${body.salaryType || existingEmployee.salaryType}).`,
          payload: {
            employeeId: id,
            employeeName: existingEmployee.fullName,
            oldSalary,
            newSalary,
            salaryType: body.salaryType || existingEmployee.salaryType,
          },
          requestedBy: session.userId || session.username || 'co-owner',
          requesterName: session.fullName || session.username || 'Co-Owner',
          status: 'PENDING',
        },
      });
      approvalSubmitted = true;
    }

    const updatedEmployee = await prisma.employee.update({
      where: { id },
      data: {
        fullName: body.fullName,
        phone: body.phone,
        address: body.address,
        role: body.role,
        salaryType: isCoOwner && isSalaryChanged ? existingEmployee.salaryType : body.salaryType,
        baseSalary: isCoOwner && isSalaryChanged ? existingEmployee.baseSalary : (newSalary !== undefined ? newSalary : undefined),
        assignedVehicleId: body.assignedVehicleId,
        avatarUrl: body.avatarUrl,
        aadhaarNo: body.aadhaarNo,
        aadhaarDocUrl: body.aadhaarDocUrl,
        panNo: body.panNo,
        panDocUrl: body.panDocUrl,
        drivingLicenseNo: body.drivingLicenseNo,
        drivingLicenseDocUrl: body.drivingLicenseDocUrl,
        bankName: body.bankName,
        accountNo: body.accountNo,
        ifscCode: body.ifscCode,
        bankDocUrl: body.bankDocUrl,
      },
    });

    return NextResponse.json({
      success: true,
      requiresApproval: approvalSubmitted,
      message: approvalSubmitted
        ? `Profile details updated. Salary modification (₹${oldSalary} → ₹${newSalary}) requires Owner confirmation and an approval request was submitted.`
        : 'Employee updated successfully!',
      data: updatedEmployee,
    });
  } catch (error) {
    console.error('Error updating employee:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update employee' },
      { status: 500 }
    );
  }
}

export async function DELETE(request, context) {
  try {
    const { session, errorResponse } = await requireApiAuth(request);
    if (errorResponse) return errorResponse;

    const params = await context?.params;
    const id = params?.id;

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Employee ID is missing' },
        { status: 400 }
      );
    }

    const existingEmployee = await prisma.employee.findUnique({ where: { id } });
    if (!existingEmployee) {
      return NextResponse.json(
        { success: false, error: 'Employee not found' },
        { status: 404 }
      );
    }

    if (session?.role === 'CO_OWNER') {
      const approval = await prisma.approvalRequest.create({
        data: {
          actionType: 'EMPLOYEE_DELETE',
          title: `Termination of Staff Member: ${existingEmployee.fullName} (${existingEmployee.employeeCode})`,
          description: `Co-Owner ${session.fullName || session.username} requested to terminate staff member ${existingEmployee.fullName} (${existingEmployee.role}).`,
          payload: {
            employeeId: id,
            employeeName: existingEmployee.fullName,
            employeeCode: existingEmployee.employeeCode,
            role: existingEmployee.role,
          },
          requestedBy: session.userId || session.username || 'co-owner',
          requesterName: session.fullName || session.username || 'Co-Owner',
          status: 'PENDING',
        },
      });

      return NextResponse.json({
        success: true,
        requiresApproval: true,
        message: `As Co-Owner, terminating ${existingEmployee.fullName} requires Owner confirmation. An approval request has been submitted to the Owner.`,
        data: approval,
      });
    }

    // Owner / Admin direct deletion
    await prisma.employee.delete({ where: { id } });

    return NextResponse.json({
      success: true,
      message: 'Employee deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting employee:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete employee' },
      { status: 500 }
    );
  }
}
