const express = require('express');
const DistributionController = require('../controllers/DistributionController');
const {
  authenticate,
  authorize,
  requireBranchAccess,
  auditLog,
} = require('../middleware/auth');

const router = express.Router();

// @route   POST /api/distribution/auto-assign/:leadId
// @desc    Auto-assign a single lead
// @access  Private (Branch Admin, Super Admin)
router.post(
  '/auto-assign/:leadId',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('auto_assign', 'Lead'),
  DistributionController.autoAssignLead,
);

// @route   POST /api/distribution/bulk-auto-assign
// @desc    Auto-assign multiple leads in bulk
// @access  Private (Branch Admin, Super Admin)
router.post(
  '/bulk-auto-assign',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('bulk_auto_assign', 'Lead'),
  DistributionController.bulkAutoAssignLeads,
);

// @route   POST /api/distribution/redistribute
// @desc    Redistribute leads from one user to others
// @access  Private (Branch Admin, Super Admin)
router.post(
  '/redistribute',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('redistribute', 'Lead'),
  DistributionController.redistributeLeads,
);

// @route   GET /api/distribution/stats
// @desc    Get distribution statistics
// @access  Private (Branch Admin, Super Admin)
router.get(
  '/stats',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  DistributionController.getDistributionStats,
);

// @route   GET /api/distribution/available-users
// @desc    Get available sales users for assignment
// @access  Private (Branch Admin, Super Admin)
router.get(
  '/available-users',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  DistributionController.getAvailableUsers,
);

// @route   GET /api/distribution/unassigned-leads
// @desc    Get unassigned leads
// @access  Private (Branch Admin, Super Admin)
router.get(
  '/unassigned-leads',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  DistributionController.getUnassignedLeads,
);

// @route   GET /api/distribution/strategies
// @desc    Get available distribution strategies
// @access  Private (Branch Admin, Super Admin)
router.get(
  '/strategies',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  DistributionController.getDistributionStrategies,
);

// @route   POST /api/distribution/manual-assign
// @desc    Manually assign leads to specific users
// @access  Private (Branch Admin, Super Admin)
router.post(
  '/manual-assign',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('manual_assign', 'Lead'),
  DistributionController.manualAssignLeads,
);

// @route   POST /api/distribution/assign-to-user
// @desc    Assign a single lead to a specific user
// @access  Private (Branch Admin, Super Admin)
router.post(
  '/assign-to-user',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('assign_to_user', 'Lead'),
  DistributionController.assignLeadToUser,
);

module.exports = router;
