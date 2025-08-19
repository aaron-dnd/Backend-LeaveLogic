const express = require('express');
const {
  createLeaveRequest,
  getLeaveRequests,
  getLeaveRequest,
  updateLeaveRequest,
  reviewLeaveRequest,
  cancelLeaveRequest,
  getLeaveStats,
  deleteLeaveRequest
} = require('../controllers/leaveController');

const { protect, authorize } = require('../middleware/auth');
const {
  validateLeaveRequest,
  validateLeaveReview,
  validateObjectId,
  validatePaginationQuery,
  validateLeaveQueryFilters
} = require('../middleware/validation');

const router = express.Router();

// All routes require authentication
router.use(protect);

// Leave request routes
router.route('/')
  .get(validatePaginationQuery, validateLeaveQueryFilters, getLeaveRequests)
  .post(validateLeaveRequest, createLeaveRequest);

// Leave statistics
router.get('/stats', getLeaveStats);

// Individual leave request routes
router.route('/:id')
  .get(validateObjectId('id'), getLeaveRequest)
  .put(validateObjectId('id'), validateLeaveRequest, updateLeaveRequest)
  .delete(validateObjectId('id'), authorize('admin', 'hr'), deleteLeaveRequest);

// Leave review routes (manager, hr, admin only)
router.patch('/:id/review', 
  validateObjectId('id'),
  validateLeaveReview,
  authorize('manager', 'hr', 'admin'),
  reviewLeaveRequest
);

// Leave cancellation
router.patch('/:id/cancel', 
  validateObjectId('id'),
  cancelLeaveRequest
);

module.exports = router;
