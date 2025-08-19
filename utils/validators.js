const validator = require('validator');

// Custom validation functions
const validators = {
  // Email validation with additional checks
  isValidEmail: (email) => {
    if (!email || typeof email !== 'string') return false;
    
    // Basic email validation
    if (!validator.isEmail(email)) return false;
    
    // Additional checks
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email) && email.length <= 254;
  },

  // Strong password validation
  isStrongPassword: (password) => {
    if (!password || typeof password !== 'string') return false;
    
    return validator.isStrongPassword(password, {
      minLength: 8,
      minLowercase: 1,
      minUppercase: 1,
      minNumbers: 1,
      minSymbols: 0, // Optional symbols
      returnScore: false
    });
  },

  // Phone number validation
  isValidPhone: (phone) => {
    if (!phone || typeof phone !== 'string') return false;
    
    // Remove all non-digit characters except +
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    
    // Check if it's a valid mobile phone
    return validator.isMobilePhone(cleanPhone, 'any', { strictMode: false });
  },

  // Employee ID validation
  isValidEmployeeId: (employeeId) => {
    if (!employeeId || typeof employeeId !== 'string') return false;
    
    // Format: EMP followed by 8 digits
    const empRegex = /^EMP\d{8}$/;
    return empRegex.test(employeeId);
  },

  // Name validation
  isValidName: (name) => {
    if (!name || typeof name !== 'string') return false;
    
    // 2-100 characters, letters, spaces, hyphens, apostrophes
    const nameRegex = /^[a-zA-Z\s\-']{2,100}$/;
    return nameRegex.test(name.trim());
  },

  // Department validation
  isValidDepartment: (department) => {
    if (!department || typeof department !== 'string') return false;
    
    const validDepartments = [
      'engineering',
      'marketing',
      'sales',
      'hr',
      'finance',
      'operations',
      'design',
      'support',
      'legal',
      'it',
      'administration'
    ];
    
    return validDepartments.includes(department.toLowerCase());
  },

  // Role validation
  isValidRole: (role) => {
    if (!role || typeof role !== 'string') return false;
    
    const validRoles = ['employee', 'manager', 'hr', 'admin'];
    return validRoles.includes(role.toLowerCase());
  },

  // Leave type validation
  isValidLeaveType: (leaveType) => {
    if (!leaveType || typeof leaveType !== 'string') return false;
    
    const validLeaveTypes = [
      'annual',
      'sick',
      'personal',
      'maternity',
      'paternity',
      'emergency',
      'bereavement',
      'study'
    ];
    
    return validLeaveTypes.includes(leaveType.toLowerCase());
  },

  // Date validation
  isValidDate: (date) => {
    if (!date) return false;
    
    const dateObj = new Date(date);
    return !isNaN(dateObj.getTime()) && dateObj instanceof Date;
  },

  // Future date validation
  isFutureDate: (date) => {
    if (!validators.isValidDate(date)) return false;
    
    const dateObj = new Date(date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    return dateObj >= today;
  },

  // Date range validation
  isValidDateRange: (startDate, endDate) => {
    if (!validators.isValidDate(startDate) || !validators.isValidDate(endDate)) {
      return false;
    }
    
    const start = new Date(startDate);
    const end = new Date(endDate);
    
    return end >= start;
  },

  // MongoDB ObjectId validation
  isValidObjectId: (id) => {
    if (!id || typeof id !== 'string') return false;
    
    return validator.isMongoId(id);
  },

  // File validation
  isValidFile: (file, allowedTypes = [], maxSizeInMB = 5) => {
    if (!file) return false;
    
    // Check file size
    const maxSizeInBytes = maxSizeInMB * 1024 * 1024;
    if (file.size > maxSizeInBytes) return false;
    
    // Check file type if specified
    if (allowedTypes.length > 0) {
      const fileExtension = file.name.split('.').pop().toLowerCase();
      return allowedTypes.includes(fileExtension);
    }
    
    return true;
  },

  // URL validation
  isValidURL: (url) => {
    if (!url || typeof url !== 'string') return false;
    
    return validator.isURL(url, {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_valid_protocol: true
    });
  },

  // Sanitization functions
  sanitizeString: (str, maxLength = 255) => {
    if (!str || typeof str !== 'string') return '';
    
    return validator.escape(str.trim()).slice(0, maxLength);
  },

  sanitizeEmail: (email) => {
    if (!email || typeof email !== 'string') return '';
    
    return validator.normalizeEmail(email, {
      lowercase: true,
      remove_dots: false,
      remove_extension: false
    }) || '';
  },

  // Business logic validators
  isValidLeaveDuration: (startDate, endDate, leaveType) => {
    if (!validators.isValidDateRange(startDate, endDate)) return false;
    
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = Math.abs(end - start);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    
    // Maximum leave duration rules
    const maxDurations = {
      annual: 30,
      sick: 90,
      personal: 10,
      maternity: 180,
      paternity: 30,
      emergency: 7,
      bereavement: 7,
      study: 365
    };
    
    const maxAllowed = maxDurations[leaveType] || 30;
    return diffDays <= maxAllowed;
  },

  // Validation result formatter
  formatValidationErrors: (errors) => {
    if (Array.isArray(errors)) {
      return errors.map(error => ({
        field: error.param || error.path,
        message: error.msg || error.message,
        value: error.value
      }));
    }
    
    if (typeof errors === 'object' && errors !== null) {
      return Object.entries(errors).map(([field, message]) => ({
        field,
        message,
        value: null
      }));
    }
    
    return [];
  }
};

// Export all validators
module.exports = validators;
