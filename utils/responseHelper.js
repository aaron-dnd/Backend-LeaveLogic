// Standardized API response helper
const sendResponse = (res, message, data = null, statusCode = 200) => {
  const response = {
    success: true,
    message,
    timestamp: new Date().toISOString()
  };

  if (data !== null) {
    response.data = data;
  }

  return res.status(statusCode).json(response);
};

// Standardized error response helper
const sendError = (res, message, statusCode = 500, errors = null) => {
  const response = {
    success: false,
    message,
    timestamp: new Date().toISOString()
  };

  if (errors) {
    response.errors = errors;
  }

  // Log error for debugging in development
  if (process.env.NODE_ENV === 'development') {
    console.error(`❌ Error ${statusCode}:`, message);
    if (errors) console.error('Details:', errors);
  }

  return res.status(statusCode).json(response);
};

// Paginated response helper
const sendPaginatedResponse = (res, message, data, pagination, statusCode = 200) => {
  const response = {
    success: true,
    message,
    data,
    pagination: {
      currentPage: pagination.page,
      totalPages: pagination.totalPages,
      totalItems: pagination.total,
      itemsPerPage: pagination.limit,
      hasNextPage: pagination.page < pagination.totalPages,
      hasPrevPage: pagination.page > 1
    },
    timestamp: new Date().toISOString()
  };

  return res.status(statusCode).json(response);
};

module.exports = {
  sendResponse,
  sendError,
  sendPaginatedResponse
};
