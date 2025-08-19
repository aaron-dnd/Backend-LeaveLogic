const express = require('express');
const {
  getUsers,
  getUserById,
  updateUser,
  deactivateUser,
  activateUser,
  getDirectReports,
  getDepartmentSummary
} = require('../controllers/userController');

const { protect, authorize } = require('../middleware/auth');
const {
  validateObjectId,
  validatePaginationQuery
} = require('../middleware/validation');
const { body } = require('express-validator');

const router = express.Router();

// All routes require authentication
router.use(protect);

// User management routes
router.get('/', 
  authorize('manager', 'hr', 'admin'),
  validatePaginationQuery,
  getUsers
);

// Department summary
router.get('/departments/summary',
  authorize('hr', 'admin'),
  getDepartmentSummary
);

// Individual user routes
router.route('/:id')
  .get(validateObjectId('id'), getUserById)
  .put(
    validateObjectId('id'),
    [
      body('name').optional().trim().isLength({ min: 2, max: 100 }),
      body('email').optional().isEmail().normalizeEmail(),
      body('department').optional().trim().isLength({ min: 2, max: 50 }),
      body('position').optional().trim().isLength({ min: 2, max: 100 }),
      body('role').optional().isIn(['employee', 'manager', 'hr', 'admin']),
      body('phone').optional().matches(/^\+?[\d\s\-\(\)]+$/),
      body('isActive').optional().isBoolean(),
      body('managerId').optional().isMongoId()
    ],
    updateUser
  );

// User activation/deactivation
router.patch('/:id/deactivate',
  validateObjectId('id'),
  authorize('hr', 'admin'),
  deactivateUser
);

router.patch('/:id/activate',
  validateObjectId('id'),
  authorize('hr', 'admin'),
  activateUser
);

// Direct reports
router.get('/:id/reports',
  validateObjectId('id'),
  authorize('manager', 'hr', 'admin'),
  getDirectReports
);

module.exports = router;
