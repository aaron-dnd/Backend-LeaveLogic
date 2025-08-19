const User = require('../models/User');
const Leave = require('../models/Leave');
const { sendResponse, sendError } = require('../utils/responseHelper');
const mongoose = require('mongoose');

// @desc    Get dashboard overview
// @route   GET /api/dashboard/overview
// @access  Private
const getDashboardOverview = async (req, res) => {
  try {
    const userId = req.user.id;
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth();
    const today = new Date();

    // Get user's leave statistics for current year
    const userLeaveStats = await Leave.aggregate([
      {
        $match: {
          employee: mongoose.Types.ObjectId(userId),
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

    // Get upcoming leaves
    const upcomingLeaves = await Leave.find({
      employee: userId,
      startDate: { $gte: today },
      status: { $in: ['pending', 'approved'] }
    })
    .sort({ startDate: 1 })
    .limit(5)
    .select('leaveType startDate endDate totalDays status');

    // Get recent leave activities
    const recentActivities = await Leave.find({
      employee: userId
    })
    .sort({ updatedAt: -1 })
    .limit(10)
    .select('leaveType startDate endDate status updatedAt reviewedAt managerComments')
    .populate('reviewedBy', 'name');

    // Get leave balance
    const user = await User.findById(userId).select('leaveBalance');

    // Prepare statistics
    const stats = {
      pending: userLeaveStats.find(s => s._id === 'pending') || { count: 0, totalDays: 0 },
      approved: userLeaveStats.find(s => s._id === 'approved') || { count: 0, totalDays: 0 },
      rejected: userLeaveStats.find(s => s._id === 'rejected') || { count: 0, totalDays: 0 },
      cancelled: userLeaveStats.find(s => s._id === 'cancelled') || { count: 0, totalDays: 0 }
    };

    const dashboardData = {
      user: {
        id: userId,
        name: req.user.name,
        role: req.user.role,
        department: req.user.department
      },
      leaveBalance: user.leaveBalance,
      statistics: stats,
      upcomingLeaves,
      recentActivities: recentActivities.slice(0, 5)
    };

    // Add manager-specific data
    if (['manager', 'hr', 'admin'].includes(req.user.role)) {
      const managerData = await getManagerDashboardData(userId, req.user.role);
      dashboardData.managerData = managerData;
    }

    sendResponse(res, 'Dashboard data retrieved successfully', dashboardData);

  } catch (error) {
    console.error('Get dashboard overview error:', error);
    sendError(res, 'Failed to retrieve dashboard data', 500);
  }
};

// @desc    Get team overview (for managers)
// @route   GET /api/dashboard/team
// @access  Private (Manager, HR, Admin)
const getTeamOverview = async (req, res) => {
  try {
    const currentYear = new Date().getFullYear();
    let teamQuery = {};

    // Role-based filtering
    if (req.user.role === 'manager') {
      const directReports = await User.find({ manager: req.user.id }).select('_id');
      const teamIds = directReports.map(user => user._id);
      teamQuery = { employee: { $in: teamIds } };
    }
    // HR and Admin can see all team data (no filtering)

    // Get team leave statistics
    const teamLeaveStats = await Leave.aggregate([
      {
        $match: {
          ...teamQuery,
          startDate: {
            $gte: new Date(currentYear, 0, 1),
            $lte: new Date(currentYear, 11, 31, 23, 59, 59)
          }
        }
      },
      {
        $group: {
          _id: {
            status: '$status',
            leaveType: '$leaveType'
          },
          count: { $sum: 1 },
          totalDays: { $sum: '$totalDays' }
        }
      }
    ]);

    // Get pending requests requiring approval
    const pendingApprovals = await Leave.find({
      ...teamQuery,
      status: 'pending'
    })
    .populate('employee', 'name email employeeId department')
    .sort({ createdAt: 1 })
    .limit(10);

    // Get team members on leave today
    const today = new Date();
    const onLeaveToday = await Leave.find({
      ...teamQuery,
      status: 'approved',
      startDate: { $lte: today },
      endDate: { $gte: today }
    })
    .populate('employee', 'name email employeeId department')
    .select('employee leaveType startDate endDate');

    // Get upcoming leaves (next 30 days)
    const next30Days = new Date();
    next30Days.setDate(today.getDate() + 30);
    
    const upcomingTeamLeaves = await Leave.find({
      ...teamQuery,
      status: 'approved',
      startDate: { $gte: today, $lte: next30Days }
    })
    .populate('employee', 'name email employeeId')
    .sort({ startDate: 1 })
    .limit(20);

    const teamData = {
      statistics: processTeamStats(teamLeaveStats),
      pendingApprovals,
      onLeaveToday,
      upcomingLeaves: upcomingTeamLeaves
    };

    sendResponse(res, 'Team overview retrieved successfully', teamData);

  } catch (error) {
    console.error('Get team overview error:', error);
    sendError(res, 'Failed to retrieve team overview', 500);
  }
};

// @desc    Get analytics data
// @route   GET /api/dashboard/analytics
// @access  Private (Manager, HR, Admin)
const getAnalytics = async (req, res) => {
  try {
    const { year = new Date().getFullYear(), department } = req.query;
    
    let matchQuery = {
      startDate: {
        $gte: new Date(year, 0, 1),
        $lte: new Date(year, 11, 31, 23, 59, 59)
      }
    };

    // Role-based filtering
    if (req.user.role === 'manager') {
      const directReports = await User.find({ manager: req.user.id }).select('_id');
      const teamIds = directReports.map(user => user._id);
      matchQuery.employee = { $in: teamIds };
    } else if (department && ['hr', 'admin'].includes(req.user.role)) {
      const deptUsers = await User.find({ department: new RegExp(department, 'i') }).select('_id');
      const deptIds = deptUsers.map(user => user._id);
      matchQuery.employee = { $in: deptIds };
    }

    // Monthly leave trends
    const monthlyTrends = await Leave.aggregate([
      { $match: matchQuery },
      {
        $group: {
          _id: {
            month: { $month: '$startDate' },
            status: '$status'
          },
          count: { $sum: 1 },
          totalDays: { $sum: '$totalDays' }
        }
      },
      {
        $group: {
          _id: '$_id.month',
          data: {
            $push: {
              status: '$_id.status',
              count: '$count',
              totalDays: '$totalDays'
            }
          }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    // Leave type distribution
    const leaveTypeDistribution = await Leave.aggregate([
      { $match: { ...matchQuery, status: { $in: ['approved', 'pending'] } } },
      {
        $group: {
          _id: '$leaveType',
          count: { $sum: 1 },
          totalDays: { $sum: '$totalDays' }
        }
      },
      { $sort: { totalDays: -1 } }
    ]);

    // Department-wise statistics (for HR/Admin)
    let departmentStats = [];
    if (['hr', 'admin'].includes(req.user.role)) {
      departmentStats = await Leave.aggregate([
        { $match: matchQuery },
        {
          $lookup: {
            from: 'users',
            localField: 'employee',
            foreignField: '_id',
            as: 'employeeData'
          }
        },
        { $unwind: '$employeeData' },
        {
          $group: {
            _id: {
              department: '$employeeData.department',
              status: '$status'
            },
            count: { $sum: 1 },
            totalDays: { $sum: '$totalDays' }
          }
        },
        {
          $group: {
            _id: '$_id.department',
            data: {
              $push: {
                status: '$_id.status',
                count: '$count',
                totalDays: '$totalDays'
              }
            },
            totalRequests: { $sum: '$count' },
            totalDays: { $sum: '$totalDays' }
          }
        },
        { $sort: { totalRequests: -1 } }
      ]);
    }

    const analytics = {
      year: parseInt(year),
      monthlyTrends,
      leaveTypeDistribution,
      departmentStats
    };

    sendResponse(res, 'Analytics data retrieved successfully', analytics);

  } catch (error) {
    console.error('Get analytics error:', error);
    sendError(res, 'Failed to retrieve analytics data', 500);
  }
};

// Helper function to get manager-specific dashboard data
const getManagerDashboardData = async (userId, userRole) => {
  try {
    let teamQuery = {};

    if (userRole === 'manager') {
      const directReports = await User.find({ manager: userId }).select('_id');
      const teamIds = directReports.map(user => user._id);
      teamQuery = { employee: { $in: teamIds } };
    }

    // Get pending approvals count
    const pendingApprovalsCount = await Leave.countDocuments({
      ...teamQuery,
      status: 'pending'
    });

    // Get team members count
    const teamMembersCount = userRole === 'manager' 
      ? await User.countDocuments({ manager: userId, isActive: true })
      : await User.countDocuments({ isActive: true });

    // Get recent team activities
    const recentTeamActivities = await Leave.find({
      ...teamQuery
    })
    .populate('employee', 'name email employeeId')
    .sort({ updatedAt: -1 })
    .limit(5)
    .select('employee leaveType startDate endDate status updatedAt');

    return {
      pendingApprovalsCount,
      teamMembersCount,
      recentTeamActivities
    };

  } catch (error) {
    console.error('Get manager dashboard data error:', error);
    return {};
  }
};

// Helper function to process team statistics
const processTeamStats = (rawStats) => {
  const stats = {
    pending: { count: 0, totalDays: 0 },
    approved: { count: 0, totalDays: 0 },
    rejected: { count: 0, totalDays: 0 },
    byLeaveType: {}
  };

  rawStats.forEach(stat => {
    const { status, leaveType } = stat._id;
    
    if (stats[status]) {
      stats[status].count += stat.count;
      stats[status].totalDays += stat.totalDays;
    }

    if (!stats.byLeaveType[leaveType]) {
      stats.byLeaveType[leaveType] = { count: 0, totalDays: 0 };
    }
    stats.byLeaveType[leaveType].count += stat.count;
    stats.byLeaveType[leaveType].totalDays += stat.totalDays;
  });

  return stats;
};

module.exports = {
  getDashboardOverview,
  getTeamOverview,
  getAnalytics
};
