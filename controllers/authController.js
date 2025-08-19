const User = require('../models/User');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { validationResult } = require('express-validator');
const { sendResponse, sendError } = require('../utils/responseHelper');

// @desc    Register user
// @route   POST /api/auth/register
// @access  Public (or Admin only in production)
const register = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed', 400, errors.array());
    }

    const { 
      name, 
      email, 
      password, 
      department, 
      position, 
      role = 'employee',
      phone,
      managerId 
    } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return sendError(res, 'User with this email already exists', 400);
    }

    // Validate manager if provided
    let manager = null;
    if (managerId) {
      manager = await User.findById(managerId);
      if (!manager || !['manager', 'hr', 'admin'].includes(manager.role)) {
        return sendError(res, 'Invalid manager selected', 400);
      }
    }

    // Create user
    const user = await User.create({
      name,
      email,
      password,
      department,
      position,
      role,
      phone,
      manager: manager ? manager._id : null
    });

    // Generate tokens
    const accessToken = user.generateAccessToken();
    const refreshToken = user.generateRefreshToken(
      req.get('User-Agent'),
      req.ip
    );

    await user.save();

    // Remove sensitive information
    const userResponse = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      position: user.position,
      employeeId: user.employeeId,
      isActive: user.isActive,
      leaveBalance: user.leaveBalance
    };

    // Set refresh token in httpOnly cookie
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
    });

    sendResponse(res, 'User registered successfully', {
      user: userResponse,
      accessToken
    }, 201);

  } catch (error) {
    console.error('Register error:', error);
    sendError(res, 'Registration failed', 500, error.message);
  }
};

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
const login = async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed', 400, errors.array());
    }

    const { email, password } = req.body;

    // Find user and include password field
    const user = await User.findOne({ email }).select('+password').populate('manager', 'name email');

    if (!user) {
      return sendError(res, 'Invalid email or password', 401);
    }

    // Check if account is locked
    if (user.isLocked) {
      return sendError(res, 'Account is temporarily locked due to too many failed login attempts. Please try again later.', 423);
    }

    // Check if account is active
    if (!user.isActive) {
      return sendError(res, 'Account is deactivated. Please contact administrator.', 403);
    }

    // Check password
    const isPasswordValid = await user.comparePassword(password);

    if (!isPasswordValid) {
      // Increment login attempts
      await user.incLoginAttempts();
      return sendError(res, 'Invalid email or password', 401);
    }

    // Reset login attempts on successful login
    if (user.loginAttempts > 0) {
      await user.resetLoginAttempts();
    }

    // Update last login
    user.lastLogin = new Date();
    
    // Clean up old refresh tokens (keep only last 5)
    if (user.refreshTokens.length > 5) {
      user.refreshTokens = user.refreshTokens.slice(-5);
    }

    // Generate new tokens
    const accessToken = user.generateAccessToken();
    const refreshToken = user.generateRefreshToken(
      req.get('User-Agent'),
      req.ip
    );

    await user.save();

    // Prepare user response
    const userResponse = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      position: user.position,
      employeeId: user.employeeId,
      avatar: user.avatar,
      isActive: user.isActive,
      lastLogin: user.lastLogin,
      leaveBalance: user.leaveBalance,
      manager: user.manager ? {
        id: user.manager._id,
        name: user.manager.name,
        email: user.manager.email
      } : null
    };

    // Set refresh token in httpOnly cookie
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
    });

    sendResponse(res, 'Login successful', {
      user: userResponse,
      accessToken
    });

  } catch (error) {
    console.error('Login error:', error);
    sendError(res, 'Login failed', 500, error.message);
  }
};

// @desc    Refresh access token
// @route   POST /api/auth/refresh
// @access  Public
const refreshToken = async (req, res) => {
  try {
    const { refreshToken } = req.cookies;

    if (!refreshToken) {
      return sendError(res, 'Refresh token not found', 401);
    }

    // Verify refresh token
    const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);

    if (!user) {
      return sendError(res, 'Invalid refresh token', 401);
    }

    // Check if refresh token exists in user's tokens array
    const tokenExists = user.refreshTokens.some(token => token.token === refreshToken);

    if (!tokenExists) {
      return sendError(res, 'Invalid refresh token', 401);
    }

    // Generate new access token
    const newAccessToken = user.generateAccessToken();

    sendResponse(res, 'Token refreshed successfully', {
      accessToken: newAccessToken
    });

  } catch (error) {
    console.error('Refresh token error:', error);
    sendError(res, 'Token refresh failed', 401);
  }
};

// @desc    Logout user
// @route   POST /api/auth/logout
// @access  Private
const logout = async (req, res) => {
  try {
    const { refreshToken } = req.cookies;
    const userId = req.user.id;

    if (refreshToken) {
      // Remove refresh token from user's tokens array
      await User.findByIdAndUpdate(userId, {
        $pull: { refreshTokens: { token: refreshToken } }
      });
    }

    // Clear refresh token cookie
    res.clearCookie('refreshToken');

    sendResponse(res, 'Logout successful');

  } catch (error) {
    console.error('Logout error:', error);
    sendError(res, 'Logout failed', 500);
  }
};

// @desc    Logout from all devices
// @route   POST /api/auth/logout-all
// @access  Private
const logoutAll = async (req, res) => {
  try {
    const userId = req.user.id;

    // Clear all refresh tokens
    await User.findByIdAndUpdate(userId, {
      $set: { refreshTokens: [] }
    });

    // Clear refresh token cookie
    res.clearCookie('refreshToken');

    sendResponse(res, 'Logged out from all devices successfully');

  } catch (error) {
    console.error('Logout all error:', error);
    sendError(res, 'Logout all failed', 500);
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .populate('manager', 'name email employeeId')
      .select('-refreshTokens');

    if (!user) {
      return sendError(res, 'User not found', 404);
    }

    sendResponse(res, 'User profile retrieved successfully', { user });

  } catch (error) {
    console.error('Get profile error:', error);
    sendError(res, 'Failed to get user profile', 500);
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
const updateProfile = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed', 400, errors.array());
    }

    const allowedFields = ['name', 'phone', 'address', 'emergencyContact'];
    const updates = {};

    // Only update allowed fields
    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const user = await User.findByIdAndUpdate(
      req.user.id,
      updates,
      { new: true, runValidators: true }
    ).select('-password -refreshTokens');

    sendResponse(res, 'Profile updated successfully', { user });

  } catch (error) {
    console.error('Update profile error:', error);
    sendError(res, 'Profile update failed', 500);
  }
};

// @desc    Change password
// @route   PUT /api/auth/change-password
// @access  Private
const changePassword = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, 'Validation failed', 400, errors.array());
    }

    const { currentPassword, newPassword } = req.body;

    // Get user with password
    const user = await User.findById(req.user.id).select('+password');

    // Check current password
    const isCurrentPasswordValid = await user.comparePassword(currentPassword);

    if (!isCurrentPasswordValid) {
      return sendError(res, 'Current password is incorrect', 400);
    }

    // Update password
    user.password = newPassword;
    await user.save();

    // Clear all refresh tokens (force re-login on all devices)
    user.refreshTokens = [];
    await user.save();

    res.clearCookie('refreshToken');

    sendResponse(res, 'Password changed successfully. Please log in again.');

  } catch (error) {
    console.error('Change password error:', error);
    sendError(res, 'Password change failed', 500);
  }
};

module.exports = {
  register,
  login,
  refreshToken,
  logout,
  logoutAll,
  getMe,
  updateProfile,
  changePassword
};
