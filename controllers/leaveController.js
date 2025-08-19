const Leave = require('../models/Leave');
const User = require('../models/User');
const { validationResult } = require('express-validator');
const { sendResponse, sendError, sendPaginatedResponse } = require('../utils/responseHelper');
const mongoose = require('mongoose');

// @desc    Create new leave request
// @route   POST /api/leaves
// @access  Private
const createLeaveRequest = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed', 400, errors.array());
    }

    const {
      leaveType,
      startDate,
      endDate,
      reason,
      emergencyContact,
      handoverNotes,
      halfDay,
      halfDayPeriod,
      workDaysOnly = true
    } = req.body;

    const employeeId = req.user.id;

    // Check for overlapping leave requests
    const conflicts = await Leave.checkConflicts(employeeId, new Date(startDate), new Date(endDate));
    
    if (conflicts.length > 0) {
      return sendError(res, 'You have conflicting leave requests for the selected dates', 400, {
        conflicts: conflicts.map(leave => ({
          id: leave._id,
          startDate: leave.startDate,
          endDate: leave.endDate,
          status: leave.status
        }))
      });
    }

    // Get employee data for leave balance validation
    const employee = await User.findById(employeeId);
    
    // Calculate total days needed
    const start = new Date(startDate);
    const end = new Date(endDate);
    let totalDays;

    if (workDaysOnly) {
      let count = 0;
      const current = new Date(start);
      
      while (current <= end) {
        const dayOfWeek = current.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) { // Not weekend
          count++;
        }
        current.setDate(current.getDate() + 1);
      }
      totalDays = halfDay ? count * 0.5 : count;
    } else {
      const diffTime = Math.abs(end - start);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      totalDays = halfDay ? diffDays * 0.5 : diffDays;
    }

    // Check leave balance (except for emergency, sick, bereavement)
    const exemptTypes = ['emergency', 'sick', 'bereavement'];
    if (!exemptTypes.includes(leaveType)) {
      const availableBalance = employee.leaveBalance[leaveType] || 0;
      if (totalDays > availableBalance) {
        return sendError(res, `Insufficient leave balance. Available: ${availableBalance} days, Requested: ${totalDays} days`, 400);
      }
    }

    // Create leave request
    const leave = await Leave.create({
      employee: employeeId,
      leaveType,
      startDate,
      endDate,
      reason,
      emergencyContact,
      handoverNotes,
      halfDay: halfDay || false,
      halfDayPeriod: halfDay ? halfDayPeriod : undefined,
      workDaysOnly,
      totalDays
    });

    // Populate employee details
    await leave.populate('employee', 'name email employeeId department position');

    sendResponse(res, 'Leave request submitted successfully', { leave }, 201);

  } catch (error) {
    console.error('Create leave request error:', error);
    sendError(res, 'Failed to create leave request', 500, error.message);
  }
};

// @desc    Get all leave requests (with filters)
// @route   GET /api/leaves
// @access  Private
const getLeaveRequests = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      status,
      leaveType,
      startDate,
      endDate,
      employee,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    // Build query
    let query = {};

    // Role-based filtering
    if (req.user.role === 'employee') {
      // Employees can only see their own requests
      query.employee = req.user.id;
    } else if (req.user.role === 'manager') {
      // Managers can see their direct reports' requests
      const directReports = await User.find({ manager: req.user.id }).select('_id');
      const reportIds = directReports.map(report => report._id);
      reportIds.push(req.user.id); // Include manager's own requests
      query.employee = { $in: reportIds };
    }
    // HR and Admin can see all requests (no additional filtering)

    // Apply filters
    if (status) {
      query.status = status;
    }

    if (leaveType) {
      query.leaveType = leaveType;
    }

    if (employee && ['hr', 'admin', 'manager'].includes(req.user.role)) {
      query.employee = employee;
    }

    if (startDate || endDate) {
      query.$or = [];
      if (startDate && endDate) {
        query.$or.push(
          { startDate: { $gte: new Date(startDate), $lte: new Date(endDate) } },
          { endDate: { $gte: new Date(startDate), $lte: new Date(endDate) } },
          { startDate: { $lte: new Date(startDate) }, endDate: { $gte: new Date(endDate) } }
        );
      } else if (startDate) {
        query.startDate = { $gte: new Date(startDate) };
      } else if (endDate) {
        query.endDate = { $lte: new Date(endDate) };
      }
    }

    // Pagination
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Sort options
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;

    // Execute query
    const leaves = await Leave.find(query)
      .populate('employee', 'name email employeeId department position avatar')
      .populate('reviewedBy', 'name email')
      .populate('coveringEmployee', 'name email employeeId')
      .sort(sortOptions)
      .skip(skip)
      .limit(limitNum);

    // Get total count for pagination
    const total = await Leave.countDocuments(query);
    const totalPages = Math.ceil(total / limitNum);

    const pagination = {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages
    };

    sendPaginatedResponse(res, 'Leave requests retrieved successfully', leaves, pagination);

  } catch (error) {
    console.error('Get leave requests error:', error);
    sendError(res, 'Failed to retrieve leave requests', 500);
  }
};

// @desc    Get single leave request
// @route   GET /api/leaves/:id
// @access  Private
const getLeaveRequest = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid leave request ID', 400);
    }

    const leave = await Leave.findById(id)
      .populate('employee', 'name email employeeId department position avatar phone emergencyContact')
      .populate('reviewedBy', 'name email employeeId')
      .populate('coveringEmployee', 'name email employeeId')
      .populate('cancelledBy', 'name email employeeId');

    if (!leave) {
      return sendError(res, 'Leave request not found', 404);
    }

    // Check permissions
    const canView = 
      leave.employee._id.toString() === req.user.id || // Own request
      req.user.role === 'hr' || 
      req.user.role === 'admin' ||
      (req.user.role === 'manager' && leave.employee.manager && leave.employee.manager.toString() === req.user.id);

    if (!canView) {
      return sendError(res, 'Access denied', 403);
    }

    sendResponse(res, 'Leave request retrieved successfully', { leave });

  } catch (error) {
    console.error('Get leave request error:', error);
    sendError(res, 'Failed to retrieve leave request', 500);
  }
};

// @desc    Update leave request
// @route   PUT /api/leaves/:id
// @access  Private
const updateLeaveRequest = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed', 400, errors.array());
    }

    const { id } = req.params;
    const {
      leaveType,
      startDate,
      endDate,
      reason,
      emergencyContact,
      handoverNotes,
      halfDay,
      halfDayPeriod
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid leave request ID', 400);
    }

    const leave = await Leave.findById(id);

    if (!leave) {
      return sendError(res, 'Leave request not found', 404);
    }

    // Check permissions - only employee can edit their own pending requests
    if (leave.employee.toString() !== req.user.id) {
      return sendError(res, 'You can only edit your own leave requests', 403);
    }

    if (!leave.canBeEdited()) {
      return sendError(res, 'Leave request cannot be edited. Only pending requests can be modified.', 400);
    }

    // Check for conflicts if dates are being changed
    if (startDate || endDate) {
      const newStartDate = startDate ? new Date(startDate) : leave.startDate;
      const newEndDate = endDate ? new Date(endDate) : leave.endDate;
      
      const conflicts = await Leave.checkConflicts(req.user.id, newStartDate, newEndDate, id);
      
      if (conflicts.length > 0) {
        return sendError(res, 'Updated dates conflict with existing leave requests', 400);
      }
    }

    // Update fields
    if (leaveType) leave.leaveType = leaveType;
    if (startDate) leave.startDate = startDate;
    if (endDate) leave.endDate = endDate;
    if (reason) leave.reason = reason;
    if (emergencyContact) leave.emergencyContact = emergencyContact;
    if (handoverNotes !== undefined) leave.handoverNotes = handoverNotes;
    if (halfDay !== undefined) leave.halfDay = halfDay;
    if (halfDayPeriod && halfDay) leave.halfDayPeriod = halfDayPeriod;

    await leave.save();

    // Populate for response
    await leave.populate('employee', 'name email employeeId department position');

    sendResponse(res, 'Leave request updated successfully', { leave });

  } catch (error) {
    console.error('Update leave request error:', error);
    sendError(res, 'Failed to update leave request', 500);
  }
};

// @desc    Review leave request (approve/reject)
// @route   PATCH /api/leaves/:id/review
// @access  Private (Manager, HR, Admin)
const reviewLeaveRequest = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed', 400, errors.array());
    }

    const { id } = req.params;
    const { status, comments } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid leave request ID', 400);
    }

    const leave = await Leave.findById(id).populate('employee');

    if (!leave) {
      return sendError(res, 'Leave request not found', 404);
    }

    if (leave.status !== 'pending') {
      return sendError(res, 'Leave request has already been reviewed', 400);
    }

    // Check permissions
    const canReview = 
      req.user.role === 'hr' || 
      req.user.role === 'admin' ||
      (req.user.role === 'manager' && leave.employee.manager && leave.employee.manager.toString() === req.user.id);

    if (!canReview) {
      return sendError(res, 'You do not have permission to review this leave request', 403);
    }

    // Update leave balance if approving
    if (status === 'approved') {
      const employee = await User.findById(leave.employee._id);
      
      // Deduct from leave balance for non-exempt types
      const exemptTypes = ['emergency', 'sick', 'bereavement'];
      if (!exemptTypes.includes(leave.leaveType)) {
        if (employee.leaveBalance[leave.leaveType] >= leave.totalDays) {
          employee.leaveBalance[leave.leaveType] -= leave.totalDays;
          await employee.save();
        } else {
          return sendError(res, 'Employee has insufficient leave balance', 400);
        }
      }
    }

    // Update leave request
    leave.status = status;
    leave.reviewedBy = req.user.id;
    leave.reviewedAt = new Date();
    leave.managerComments = comments;

    await leave.save();

    // Populate for response
    await leave.populate('reviewedBy', 'name email');

    // TODO: Send email notification to employee
    // await sendLeaveNotification(leave.employee, leave, status);

    sendResponse(res, `Leave request ${status} successfully`, { leave });

  } catch (error) {
    console.error('Review leave request error:', error);
    sendError(res, 'Failed to review leave request', 500);
  }
};

// @desc    Cancel leave request
// @route   PATCH /api/leaves/:id/cancel
// @access  Private
const cancelLeaveRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid leave request ID', 400);
    }

    const leave = await Leave.findById(id).populate('employee');

    if (!leave) {
      return sendError(res, 'Leave request not found', 404);
    }

    // Check permissions
    const canCancel = 
      leave.employee._id.toString() === req.user.id || // Own request
      req.user.role === 'hr' || 
      req.user.role === 'admin';

    if (!canCancel) {
      return sendError(res, 'You do not have permission to cancel this leave request', 403);
    }

    if (!leave.canBeCancelled()) {
      return sendError(res, 'Leave request cannot be cancelled', 400);
    }

    // If leave was approved, restore leave balance
    if (leave.status === 'approved') {
      const employee = await User.findById(leave.employee._id);
      const exemptTypes = ['emergency', 'sick', 'bereavement'];
      
      if (!exemptTypes.includes(leave.leaveType)) {
        employee.leaveBalance[leave.leaveType] += leave.totalDays;
        await employee.save();
      }
    }

    // Update leave request
    leave.status = 'cancelled';
    leave.cancelledBy = req.user.id;
    leave.cancelledAt = new Date();
    leave.cancellationReason = reason;

    await leave.save();

    sendResponse(res, 'Leave request cancelled successfully', { leave });

  } catch (error) {
    console.error('Cancel leave request error:', error);
    sendError(res, 'Failed to cancel leave request', 500);
  }
};

// @desc    Get leave statistics
// @route   GET /api/leaves/stats
// @access  Private
const getLeaveStats = async (req, res) => {
  try {
    const { year = new Date().getFullYear(), employeeId } = req.query;
    
    let targetEmployeeId = req.user.id;

    // Allow managers/HR/admin to get stats for other employees
    if (employeeId && ['manager', 'hr', 'admin'].includes(req.user.role)) {
      targetEmployeeId = employeeId;
    }

    const stats = await Leave.getLeaveStats(targetEmployeeId, parseInt(year));

    // Get employee's current leave balance
    const employee = await User.findById(targetEmployeeId).select('leaveBalance');

    const response = {
      year: parseInt(year),
      employeeId: targetEmployeeId,
      leaveBalance: employee.leaveBalance,
      usageStats: stats,
      totalUsed: stats.reduce((total, stat) => total + stat.totalDays, 0)
    };

    sendResponse(res, 'Leave statistics retrieved successfully', response);

  } catch (error) {
    console.error('Get leave stats error:', error);
    sendError(res, 'Failed to retrieve leave statistics', 500);
  }
};

// @desc    Delete leave request
// @route   DELETE /api/leaves/:id
// @access  Private (Admin/HR only)
const deleteLeaveRequest = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid leave request ID', 400);
    }

    const leave = await Leave.findById(id);

    if (!leave) {
      return sendError(res, 'Leave request not found', 404);
    }

    // Only admin and HR can delete leave requests
    if (!['admin', 'hr'].includes(req.user.role)) {
      return sendError(res, 'Access denied. Only administrators can delete leave requests.', 403);
    }

    await Leave.findByIdAndDelete(id);

    sendResponse(res, 'Leave request deleted successfully');

  } catch (error) {
    console.error('Delete leave request error:', error);
    sendError(res, 'Failed to delete leave request', 500);
  }
};

module.exports = {
  createLeaveRequest,
  getLeaveRequests,
  getLeaveRequest,
  updateLeaveRequest,
  reviewLeaveRequest,
  cancelLeaveRequest,
  getLeaveStats,
  deleteLeaveRequest
};
