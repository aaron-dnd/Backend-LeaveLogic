const express = require('express');
const {
  register,
  login,
  refreshToken,
  logout,
  logoutAll,
  getMe,
  updateProfile,
  changePassword
} = require('../controllers/authController');

const { 
  protect, 
  authorize, 
  sensitiveOperationLimit 
} = require('../middleware/auth');

const {
  validateUserRegistration,
  validateUserLogin,
  validateProfileUpdate,
  validatePasswordChange
} = require('../middleware/validation');

const router = express.Router();

// Public routes
router.post('/register', validateUserRegistration, register);
router.post('/login', validateUserLogin, login);
router.post('/refresh', refreshToken);

// Protected routes
router.use(protect); // All routes below require authentication

router.get('/me', getMe);
router.post('/logout', logout);
router.post('/logout-all', logoutAll);
router.put('/profile', validateProfileUpdate, updateProfile);
router.put('/change-password', 
  sensitiveOperationLimit,
  validatePasswordChange, 
  changePassword
);

module.exports = router;
