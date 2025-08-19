const express = require('express');
const {
  getDashboardOverview,
  getTeamOverview,
  getAnalytics
} = require('../controllers/dashboardController');

const { protect, authorize } = require('../middleware/auth');
const { query } = require('express-validator');

const router = express.Router();

// All routes require authentication
router.use(protect);

// Personal dashboard overview
router.get('/overview', getDashboardOverview);

// Team overview (for managers, HR, admin)
router.get('/team', 
  authorize('manager', 'hr', 'admin'),
  getTeamOverview
);

// Analytics data
router.get('/analytics',
  authorize('manager', 'hr', 'admin'),
  [
    query('year').optional().isInt({ min: 2020, max: 2050 }),
    query('department').optional().isString().trim()
  ],
  getAnalytics
);

module.exports = router;
