const express = require('express');
const BranchController = require('../controllers/BranchController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/branches
// @desc    Get all branches
// @access  Private (All authenticated users)
router.get('/', authenticate, BranchController.getAllBranches);

// @route   GET /api/branches/:id
// @desc    Get branch by ID
// @access  Private (All authenticated users)
router.get('/:id', authenticate, BranchController.getBranchById);

// @route   POST /api/branches
// @desc    Create new branch
// @access  Private (Super Admin only)
router.post(
  '/',
  authenticate,
  authorize('super_admin'),
  auditLog('create', 'Branch'),
  BranchController.createBranch,
);

// @route   PUT /api/branches/:id
// @desc    Update branch
// @access  Private (Super Admin only)
router.put(
  '/:id',
  authenticate,
  authorize('super_admin'),
  auditLog('update', 'Branch'),
  BranchController.updateBranch,
);

// @route   DELETE /api/branches/:id
// @desc    Delete/Deactivate branch
// @access  Private (Super Admin only)
router.delete(
  '/:id',
  authenticate,
  authorize('super_admin'),
  auditLog('delete', 'Branch'),
  BranchController.deleteBranch,
);

// @route   PUT /api/branches/:id/activate
// @desc    Activate branch
// @access  Private (Super Admin only)
router.put(
  '/:id/activate',
  authenticate,
  authorize('super_admin'),
  auditLog('activate', 'Branch'),
  BranchController.activateBranch,
);

// @route   GET /api/branches/:id/users
// @desc    Get users in a branch
// @access  Private (Super Admin, Branch Admin for their own branch)
router.get('/:id/users', authenticate, BranchController.getBranchUsers);

// @route   GET /api/branches/:id/leads
// @desc    Get leads in a branch
// @access  Private (Super Admin, Branch Admin for their own branch)
router.get('/:id/leads', authenticate, BranchController.getBranchLeads);

// @route   GET /api/branches/:id/stats
// @desc    Get branch statistics
// @access  Private (Super Admin, Branch Admin for their own branch)
router.get('/:id/stats', authenticate, BranchController.getBranchStatistics);

module.exports = router;
