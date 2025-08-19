const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendError } = require('../utils/responseHelper');

// Protect routes - verify JWT token
const protect = async (req, res, next) => {
  try {
    let token;

    // Check for token in Authorization header
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    // Check for token in cookies (alternative method)
    if (!token && req.cookies.accessToken) {
      token = req.cookies.accessToken;
    }

    if (!token) {
      return sendError(res, 'Access denied. No token provided.', 401);
    }

    try {
      // Verify token
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      // Get user from token
      const user = await User.findById(decoded.id).select('-password -refreshTokens');

      if (!user) {
        return sendError(res, 'Invalid token. User not found.', 401);
      }

      // Check if user account is active
      if (!user.isActive) {
        return sendError(res, 'Account is deactivated.', 403);
      }

      // Add user to request object
      req.user = user;
      next();

    } catch (tokenError) {
      if (tokenError.name === 'TokenExpiredError') {
        return sendError(res, 'Access token expired', 401);
      } else if (tokenError.name === 'JsonWebTokenError') {
        return sendError(res, 'Invalid access token', 401);
      } else {
        return sendError(res, 'Token verification failed', 401);
      }
    }

  } catch (error) {
    console.error('Auth middleware error:', error);
    return sendError(res, 'Authentication failed', 500);
  }
};

// Authorize roles
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 'Access denied. Please log in.', 401);
    }

    if (!roles.includes(req.user.role)) {
      return sendError(res, `Access denied. Required role: ${roles.join(' or ')}`, 403);
    }

    next();
  };
};

// Optional auth - doesn't fail if no token provided
const optionalAuth = async (req, res, next) => {
  try {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.id).select('-password -refreshTokens');
        
        if (user && user.isActive) {
          req.user = user;
        }
      } catch (tokenError) {
        // Silently ignore token errors in optional auth
        console.log('Optional auth token error:', tokenError.message);
      }
    }

    next();
  } catch (error) {
    console.error('Optional auth error:', error);
    next(); // Continue even if there's an error
  }
};

// Check if user is manager of the employee
const isManagerOf = async (req, res, next) => {
  try {
    const { employeeId } = req.params;
    const managerId = req.user.id;

    // Admin and HR can access all employees
    if (['admin', 'hr'].includes(req.user.role)) {
      return next();
    }

    // Check if the current user is the manager of the specified employee
    const employee = await User.findById(employeeId);
    
    if (!employee) {
      return sendError(res, 'Employee not found', 404);
    }

    if (employee.manager && employee.manager.toString() === managerId) {
      return next();
    }

    // User can access their own data
    if (employeeId === managerId) {
      return next();
    }

    return sendError(res, 'Access denied. You can only access your direct reports.', 403);

  } catch (error) {
    console.error('Manager authorization error:', error);
    return sendError(res, 'Authorization failed', 500);
  }
};

// Rate limiting for sensitive operations
const sensitiveOperationLimit = (req, res, next) => {
  // This could be enhanced with Redis for distributed rate limiting
  // For now, we'll implement basic in-memory rate limiting
  const clientId = req.ip + ':' + (req.user ? req.user.id : 'anonymous');
  
  if (!global.rateLimitStore) {
    global.rateLimitStore = new Map();
  }

  const now = Date.now();
  const windowMs = 15 * 60 * 1000; // 15 minutes
  const maxAttempts = 3;

  const clientData = global.rateLimitStore.get(clientId) || { count: 0, resetTime: now + windowMs };

  if (now > clientData.resetTime) {
    clientData.count = 1;
    clientData.resetTime = now + windowMs;
  } else {
    clientData.count++;
  }

  global.rateLimitStore.set(clientId, clientData);

  if (clientData.count > maxAttempts) {
    const timeLeft = Math.round((clientData.resetTime - now) / 1000 / 60);
    return sendError(res, `Too many attempts. Try again in ${timeLeft} minutes.`, 429);
  }

  next();
};

module.exports = {
  protect,
  authorize,
  optionalAuth,
  isManagerOf,
  sensitiveOperationLimit
};
