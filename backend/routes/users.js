const express = require('express');
const UserController = require('../controllers/UserController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/users
// @desc    Get all users (with filtering and pagination)
// @access  Private (Super Admin, Branch Admin)
router.get(
  '/',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  UserController.getAllUsers,
);

// @route   GET /api/users/assignable
// @desc    Get assignable users for current user (branch users + admins for sales)
// @access  Private (All authenticated users)
router.get(
  '/assignable',
  authenticate,
  UserController.getAssignableUsers,
);

// @route   GET /api/users/:id
// @desc    Get user by ID
// @access  Private (Super Admin, Branch Admin)
router.get(
  '/:id',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  UserController.getUserById,
);

// @route   PUT /api/users/:id
// @desc    Update user
// @access  Private (Super Admin, Branch Admin - limited)
router.put(
  '/:id',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('update', 'User'),
  UserController.updateUser,
);

// @route   DELETE /api/users/:id
// @desc    Delete/Deactivate user
// @access  Private (Super Admin only)
router.delete(
  '/:id',
  authenticate,
  authorize('super_admin'),
  auditLog('delete', 'User'),
  UserController.deleteUser,
);

// @route   GET /api/users/branch/:branchId
// @desc    Get users by branch
// @access  Private (Super Admin, Branch Admin)
router.get(
  '/branch/:branchId',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  UserController.getUsersByBranch,
);

// @route   GET /api/users/role/:role
// @desc    Get users by role
// @access  Private (Super Admin, Branch Admin)
router.get(
  '/role/:role',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  UserController.getUsersByRole,
);

// @route   PUT /api/users/:id/activate
// @desc    Activate user
// @access  Private (Super Admin only)
router.put(
  '/:id/activate',
  authenticate,
  authorize('super_admin'),
  auditLog('update', 'User'),
  UserController.activateUser,
);

// @route   PUT /api/users/:id/reset-password
// @desc    Reset user password (Super Admin only)
// @access  Private (Super Admin only)
router.put(
  '/:id/reset-password',
  authenticate,
  authorize('super_admin'),
  auditLog('password_change', 'User'),
  UserController.resetPassword,
);

module.exports = router;
