const User = require('../models/User');
const Leave = require('../models/Leave');
const { validationResult } = require('express-validator');
const { sendResponse, sendError, sendPaginatedResponse } = require('../utils/responseHelper');
const mongoose = require('mongoose');

// @desc    Get all users (with pagination and filters)
// @route   GET /api/users
// @access  Private (Manager, HR, Admin)
const getUsers = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      department,
      role,
      search,
      sortBy = 'name',
      sortOrder = 'asc',
      isActive
    } = req.query;

    // Build query based on user role
    let query = {};

    // Role-based filtering
    if (req.user.role === 'manager') {
      // Managers can see their direct reports + themselves
      const directReports = await User.find({ manager: req.user.id }).select('_id');
      const userIds = directReports.map(user => user._id);
      userIds.push(req.user.id);
      query._id = { $in: userIds };
    }
    // HR and Admin can see all users (no additional filtering)

    // Apply filters
    if (department) {
      query.department = new RegExp(department, 'i');
    }

    if (role) {
      query.role = role;
    }

    if (isActive !== undefined) {
      query.isActive = isActive === 'true';
    }

    if (search) {
      query.$or = [
        { name: new RegExp(search, 'i') },
        { email: new RegExp(search, 'i') },
        { employeeId: new RegExp(search, 'i') }
      ];
    }

    // Pagination
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Sort options
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;

    // Execute query
    const users = await User.find(query)
      .select('-password -refreshTokens -passwordResetToken -emailVerificationToken')
      .populate('manager', 'name email employeeId')
      .sort(sortOptions)
      .skip(skip)
      .limit(limitNum);

    // Get total count for pagination
    const total = await User.countDocuments(query);
    const totalPages = Math.ceil(total / limitNum);

    const pagination = {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages
    };

    sendPaginatedResponse(res, 'Users retrieved successfully', users, pagination);

  } catch (error) {
    console.error('Get users error:', error);
    sendError(res, 'Failed to retrieve users', 500);
  }
};

// @desc    Get user by ID
// @route   GET /api/users/:id
// @access  Private
const getUserById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid user ID', 400);
    }

    // Check permissions
    const canView = 
      id === req.user.id || // Own profile
      req.user.role === 'hr' || 
      req.user.role === 'admin' ||
      (req.user.role === 'manager' && await checkIfDirectReport(req.user.id, id));

    if (!canView) {
      return sendError(res, 'Access denied', 403);
    }

    const user = await User.findById(id)
      .select('-password -refreshTokens -passwordResetToken -emailVerificationToken')
      .populate('manager', 'name email employeeId');

    if (!user) {
      return sendError(res, 'User not found', 404);
    }

    // Get additional user stats if requesting own profile or authorized
    if (id === req.user.id || ['hr', 'admin'].includes(req.user.role)) {
      const currentYear = new Date().getFullYear();
      const leaveStats = await Leave.aggregate([
        {
          $match: {
            employee: mongoose.Types.ObjectId(id),
            startDate: { 
              $gte: new Date(currentYear, 0, 1),
              $lte: new Date(currentYear, 11, 31, 23, 59, 59)
            }
          }
        },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalDays: { $sum: '$totalDays' }
          }
        }
      ]);

      user.leaveStats = leaveStats;
    }

    sendResponse(res, 'User retrieved successfully', { user });

  } catch (error) {
    console.error('Get user error:', error);
    sendError(res, 'Failed to retrieve user', 500);
  }
};

// @desc    Update user
// @route   PUT /api/users/:id
// @access  Private (HR, Admin, or own profile)
const updateUser = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed', 400, errors.array());
    }

    const { id } = req.params;
    const {
      name,
      email,
      department,
      position,
      role,
      phone,
      address,
      emergencyContact,
      leaveBalance,
      managerId,
      isActive
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid user ID', 400);
    }

    // Check permissions
    const isOwnProfile = id === req.user.id;
    const canUpdate = 
      isOwnProfile || 
      req.user.role === 'hr' || 
      req.user.role === 'admin';

    if (!canUpdate) {
      return sendError(res, 'Access denied', 403);
    }

    const user = await User.findById(id);
    if (!user) {
      return sendError(res, 'User not found', 404);
    }

    // Define what fields each role can update
    const updates = {};

    if (isOwnProfile) {
      // Users can update their own basic info
      if (name) updates.name = name;
      if (phone) updates.phone = phone;
      if (address) updates.address = address;
      if (emergencyContact) updates.emergencyContact = emergencyContact;
    } else {
      // HR and Admin can update more fields
      if (name) updates.name = name;
      if (email) updates.email = email;
      if (department) updates.department = department;
      if (position) updates.position = position;
      if (phone) updates.phone = phone;
      if (address) updates.address = address;
      if (emergencyContact) updates.emergencyContact = emergencyContact;
      if (isActive !== undefined) updates.isActive = isActive;

      // Only admin can update role and leave balance
      if (req.user.role === 'admin') {
        if (role) updates.role = role;
        if (leaveBalance) updates.leaveBalance = leaveBalance;
      }

      // HR and Admin can update manager
      if (['hr', 'admin'].includes(req.user.role)) {
        if (managerId) {
          const manager = await User.findById(managerId);
          if (!manager || !['manager', 'hr', 'admin'].includes(manager.role)) {
            return sendError(res, 'Invalid manager selected', 400);
          }
          updates.manager = managerId;
        } else if (managerId === null || managerId === '') {
          updates.manager = null;
        }
      }
    }

    const updatedUser = await User.findByIdAndUpdate(
      id,
      updates,
      { new: true, runValidators: true }
    )
    .select('-password -refreshTokens -passwordResetToken -emailVerificationToken')
    .populate('manager', 'name email employeeId');

    sendResponse(res, 'User updated successfully', { user: updatedUser });

  } catch (error) {
    console.error('Update user error:', error);
    if (error.code === 11000) {
      return sendError(res, 'Email already exists', 400);
    }
    sendError(res, 'Failed to update user', 500);
  }
};

// @desc    Deactivate user
// @route   PATCH /api/users/:id/deactivate
// @access  Private (HR, Admin only)
const deactivateUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid user ID', 400);
    }

    // Prevent self-deactivation
    if (id === req.user.id) {
      return sendError(res, 'You cannot deactivate your own account', 400);
    }

    const user = await User.findByIdAndUpdate(
      id,
      { isActive: false },
      { new: true }
    ).select('-password -refreshTokens');

    if (!user) {
      return sendError(res, 'User not found', 404);
    }

    sendResponse(res, 'User deactivated successfully', { user });

  } catch (error) {
    console.error('Deactivate user error:', error);
    sendError(res, 'Failed to deactivate user', 500);
  }
};

// @desc    Activate user
// @route   PATCH /api/users/:id/activate
// @access  Private (HR, Admin only)
const activateUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid user ID', 400);
    }

    const user = await User.findByIdAndUpdate(
      id,
      { isActive: true },
      { new: true }
    ).select('-password -refreshTokens');

    if (!user) {
      return sendError(res, 'User not found', 404);
    }

    sendResponse(res, 'User activated successfully', { user });

  } catch (error) {
    console.error('Activate user error:', error);
    sendError(res, 'Failed to activate user', 500);
  }
};

// @desc    Get user's direct reports
// @route   GET /api/users/:id/reports
// @access  Private (Manager, HR, Admin)
const getDirectReports = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 'Invalid user ID', 400);
    }

    // Check permissions
    const canView = 
      id === req.user.id || // Own reports
      req.user.role === 'hr' || 
      req.user.role === 'admin';

    if (!canView) {
      return sendError(res, 'Access denied', 403);
    }

    const reports = await User.find({ manager: id })
      .select('-password -refreshTokens -passwordResetToken -emailVerificationToken')
      .sort({ name: 1 });

    sendResponse(res, 'Direct reports retrieved successfully', { reports });

  } catch (error) {
    console.error('Get direct reports error:', error);
    sendError(res, 'Failed to retrieve direct reports', 500);
  }
};

// @desc    Get department summary
// @route   GET /api/users/departments/summary
// @access  Private (HR, Admin)
const getDepartmentSummary = async (req, res) => {
  try {
    const summary = await User.aggregate([
      {
        $match: { isActive: true }
      },
      {
        $group: {
          _id: '$department',
          totalEmployees: { $sum: 1 },
          roles: { 
            $push: '$role' 
          }
        }
      },
      {
        $project: {
          department: '$_id',
          totalEmployees: 1,
          managers: {
            $size: {
              $filter: {
                input: '$roles',
                cond: { $eq: ['$$this', 'manager'] }
              }
            }
          },
          employees: {
            $size: {
              $filter: {
                input: '$roles',
                cond: { $eq: ['$$this', 'employee'] }
              }
            }
          }
        }
      },
      {
        $sort: { department: 1 }
      }
    ]);

    sendResponse(res, 'Department summary retrieved successfully', { summary });

  } catch (error) {
    console.error('Get department summary error:', error);
    sendError(res, 'Failed to retrieve department summary', 500);
  }
};

// Helper function to check if user is a direct report
const checkIfDirectReport = async (managerId, employeeId) => {
  const employee = await User.findById(employeeId);
  return employee && employee.manager && employee.manager.toString() === managerId;
};

module.exports = {
  getUsers,
  getUserById,
  updateUser,
  deactivateUser,
  activateUser,
  getDirectReports,
  getDepartmentSummary
};
