const express = require('express');
const AuthController = require('../controllers/AuthController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');

const router = express.Router();

// @route   POST /api/auth/init
// @desc    Initialize first super admin user (only if no users exist)
// @access  Public (one-time only)
router.post('/init', AuthController.initializeFirstAdmin);

// @route   POST /api/auth/register
// @desc    Register a new user (Super Admin and Branch Admin)
// @access  Private (Super Admin, Branch Admin)
router.post(
  '/register',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('create', 'User'),
  AuthController.register,
);

// @route   POST /api/auth/login
// @desc    Login user
// @access  Public
router.post('/login', AuthController.login);

// @route   POST /api/auth/logout
// @desc    Logout user
// @access  Private
router.post('/logout', authenticate, AuthController.logout);

// @route   GET /api/auth/me
// @desc    Get current user profile
// @access  Private
router.get('/me', authenticate, AuthController.getProfile);

// @route   PUT /api/auth/profile
// @desc    Update user profile
// @access  Private
router.put(
  '/profile',
  authenticate,
  auditLog('update', 'User'),
  AuthController.updateProfile,
);

// @route   PUT /api/auth/change-password
// @desc    Change user password
// @access  Private
router.put(
  '/change-password',
  authenticate,
  auditLog('password_change', 'User'),
  AuthController.changePassword,
);

// @route   POST /api/auth/refresh
// @desc    Refresh access token using refresh token
// @access  Public (with valid refresh token)
router.post('/refresh', AuthController.refreshToken);

module.exports = router;
