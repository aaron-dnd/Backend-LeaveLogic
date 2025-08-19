const { body, param, query } = require('express-validator');

// User registration validation
const validateUserRegistration = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email'),
  
  body('password')
    .isLength({ min: 6, max: 128 })
    .withMessage('Password must be between 6 and 128 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('Password must contain at least one lowercase letter, one uppercase letter, and one number'),
  
  body('department')
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('Department is required'),
  
  body('position')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Position is required'),
  
  body('role')
    .optional()
    .isIn(['employee', 'manager', 'hr', 'admin'])
    .withMessage('Role must be employee, manager, hr, or admin'),
  
  body('phone')
    .optional()
    .matches(/^\+?[\d\s\-\(\)]+$/)
    .withMessage('Please provide a valid phone number'),
  
  body('managerId')
    .optional()
    .isMongoId()
    .withMessage('Manager ID must be a valid ID')
];

// User login validation
const validateUserLogin = [
  body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email'),
  
  body('password')
    .notEmpty()
    .withMessage('Password is required')
];

// Profile update validation
const validateProfileUpdate = [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Name must be between 2 and 100 characters'),
  
  body('phone')
    .optional()
    .matches(/^\+?[\d\s\-\(\)]+$/)
    .withMessage('Please provide a valid phone number'),
  
  body('address.street')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('Street address cannot exceed 200 characters'),
  
  body('address.city')
    .optional()
    .trim()
    .isLength({ max: 100 })
    .withMessage('City cannot exceed 100 characters'),
  
  body('address.state')
    .optional()
    .trim()
    .isLength({ max: 100 })
    .withMessage('State cannot exceed 100 characters'),
  
  body('address.zipCode')
    .optional()
    .trim()
    .matches(/^[\d\w\s\-]+$/)
    .withMessage('Please provide a valid zip code'),
  
  body('emergencyContact.name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Emergency contact name must be between 2 and 100 characters'),
  
  body('emergencyContact.phone')
    .optional()
    .matches(/^\+?[\d\s\-\(\)]+$/)
    .withMessage('Please provide a valid emergency contact phone number'),
  
  body('emergencyContact.relationship')
    .optional()
    .trim()
    .isLength({ max: 50 })
    .withMessage('Relationship cannot exceed 50 characters')
];

// Password change validation
const validatePasswordChange = [
  body('currentPassword')
    .notEmpty()
    .withMessage('Current password is required'),
  
  body('newPassword')
    .isLength({ min: 6, max: 128 })
    .withMessage('New password must be between 6 and 128 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('New password must contain at least one lowercase letter, one uppercase letter, and one number'),
  
  body('confirmPassword')
    .custom((value, { req }) => {
      if (value !== req.body.newPassword) {
        throw new Error('Password confirmation does not match new password');
      }
      return true;
    })
];

// Leave request validation
const validateLeaveRequest = [
  body('leaveType')
    .isIn(['annual', 'sick', 'personal', 'maternity', 'paternity', 'emergency', 'bereavement', 'study'])
    .withMessage('Please select a valid leave type'),
  
  body('startDate')
    .isISO8601()
    .toDate()
    .withMessage('Please provide a valid start date')
    .custom((value) => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (value < today) {
        throw new Error('Start date cannot be in the past');
      }
      return true;
    }),
  
  body('endDate')
    .isISO8601()
    .toDate()
    .withMessage('Please provide a valid end date')
    .custom((value, { req }) => {
      if (value < req.body.startDate) {
        throw new Error('End date must be after or equal to start date');
      }
      return true;
    }),
  
  body('reason')
    .trim()
    .isLength({ min: 10, max: 500 })
    .withMessage('Reason must be between 10 and 500 characters'),
  
  body('emergencyContact.name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Emergency contact name must be between 2 and 100 characters'),
  
  body('emergencyContact.phone')
    .optional()
    .matches(/^\+?[\d\s\-\(\)]+$/)
    .withMessage('Please provide a valid emergency contact phone number'),
  
  body('handoverNotes')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Handover notes cannot exceed 1000 characters'),
  
  body('halfDay')
    .optional()
    .isBoolean()
    .withMessage('Half day must be true or false'),
  
  body('halfDayPeriod')
    .optional()
    .isIn(['morning', 'afternoon'])
    .withMessage('Half day period must be morning or afternoon'),
  
  body('workDaysOnly')
    .optional()
    .isBoolean()
    .withMessage('Work days only must be true or false')
];

// Leave review validation
const validateLeaveReview = [
  body('status')
    .isIn(['approved', 'rejected'])
    .withMessage('Status must be approved or rejected'),
  
  body('comments')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Comments cannot exceed 500 characters')
    .custom((value, { req }) => {
      if (req.body.status === 'rejected' && (!value || value.trim().length === 0)) {
        throw new Error('Comments are required when rejecting a leave request');
      }
      return true;
    })
];

// MongoDB ObjectId validation
const validateObjectId = (paramName) => [
  param(paramName)
    .isMongoId()
    .withMessage(`${paramName} must be a valid ID`)
];

// Query parameter validation for pagination
const validatePaginationQuery = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
  
  query('sortBy')
    .optional()
    .isIn(['createdAt', 'startDate', 'endDate', 'status', 'leaveType', 'totalDays'])
    .withMessage('Invalid sort field'),
  
  query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('Sort order must be asc or desc')
];

// Leave query filters validation
const validateLeaveQueryFilters = [
  query('status')
    .optional()
    .isIn(['pending', 'approved', 'rejected', 'cancelled'])
    .withMessage('Invalid status filter'),
  
  query('leaveType')
    .optional()
    .isIn(['annual', 'sick', 'personal', 'maternity', 'paternity', 'emergency', 'bereavement', 'study'])
    .withMessage('Invalid leave type filter'),
  
  query('startDate')
    .optional()
    .isISO8601()
    .withMessage('Start date must be a valid date'),
  
  query('endDate')
    .optional()
    .isISO8601()
    .withMessage('End date must be a valid date'),
  
  query('employee')
    .optional()
    .isMongoId()
    .withMessage('Employee ID must be valid'),
  
  query('year')
    .optional()
    .isInt({ min: 2020, max: 2050 })
    .withMessage('Year must be between 2020 and 2050')
];

// File upload validation
const validateFileUpload = [
  body('fileType')
    .optional()
    .isIn(['image', 'document', 'medical'])
    .withMessage('Invalid file type')
];

module.exports = {
  validateUserRegistration,
  validateUserLogin,
  validateProfileUpdate,
  validatePasswordChange,
  validateLeaveRequest,
  validateLeaveReview,
  validateObjectId,
  validatePaginationQuery,
  validateLeaveQueryFilters,
  validateFileUpload
};
