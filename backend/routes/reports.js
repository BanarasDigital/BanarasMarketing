const express = require('express');
const ReportController = require('../controllers/ReportController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/reports/leads
// @desc    Get lead reports with filtering and analytics
// @access  Private (All authenticated users)
router.get('/leads', authenticate, ReportController.exportLeads);

// @route   GET /api/reports/performance
// @desc    Get performance reports for users/branches
// @access  Private (Branch Admin, Super Admin)
router.get(
  '/performance',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  ReportController.getPerformanceReport,
);

// @route   GET /api/reports/conversion
// @desc    Get conversion analytics and funnel reports
// @access  Private (All authenticated users)
router.get('/conversion', authenticate, ReportController.getConversionReport);

// @route   GET /api/reports/dashboard
// @desc    Get dashboard summary statistics
// @access  Private (All authenticated users)
router.get('/dashboard', authenticate, ReportController.getDashboard);

// @route   GET /api/reports/export/leads
// @desc    Export lead data to CSV/Excel
// @access  Private (Branch Admin, Super Admin)
router.get(
  '/export/leads',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  ReportController.exportLeads,
);

// @route   GET /api/reports/export/performance
// @desc    Export performance data to CSV/Excel
// @access  Private (Branch Admin, Super Admin)
router.get(
  '/export/performance',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  ReportController.getPerformanceReport,
);

// @route   GET /api/reports/trends
// @desc    Get trend analysis for leads and conversions
// @access  Private (All authenticated users)
router.get('/trends', authenticate, ReportController.getConversionReport);

// @route   GET /api/reports/forecast
// @desc    Get sales forecast and predictions
// @access  Private (Branch Admin, Super Admin)
router.get(
  '/forecast',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  ReportController.getPerformanceReport,
);

module.exports = router;
