const express = require('express');
const LeadController = require('../controllers/LeadController');
const {
  authenticate,
  authorize,
  requireBranchAccess,
  auditLog,
} = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/leads
// @desc    Get all leads (with filtering and pagination)
// @access  Private (All authenticated users)
router.get('/', authenticate, LeadController.getAllLeads);

// @route   GET /api/leads/follow-up/due
// @desc    Get leads with follow-up due
// @access  Private (All authenticated users)
router.get('/follow-up/due', authenticate, LeadController.getFollowUpDueLeads);

// @route   GET /api/leads/:id
// @desc    Get lead by ID
// @access  Private (All authenticated users)
router.get('/:id', authenticate, LeadController.getLeadById);

// @route   POST /api/leads
// @desc    Create new lead
// @access  Private (All authenticated users)
router.post(
  '/',
  authenticate,
  auditLog('create', 'Lead'),
  LeadController.createLead,
);

// @route   PUT /api/leads/:id
// @desc    Update lead
// @access  Private (All authenticated users)
router.put(
  '/:id',
  authenticate,
  auditLog('update', 'Lead'),
  LeadController.updateLead,
);

// @route   DELETE /api/leads/:id
// @desc    Delete/Deactivate lead
// @access  Private (Branch Admin, Super Admin)
router.delete(
  '/:id',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('delete', 'Lead'),
  LeadController.deleteLead,
);

// @route   PUT /api/leads/:id/status
// @desc    Update lead status
// @access  Private (All authenticated users)
router.put(
  '/:id/status',
  authenticate,
  auditLog('update', 'Lead'),
  LeadController.updateLeadStatus,
);

// @route   PUT /api/leads/:id/assign
// @desc    Assign lead to user
// @access  Private (Branch Admin, Super Admin)
router.put(
  '/:id/assign',
  authenticate,
  authorize('super_admin', 'branch_admin'),
  auditLog('assign', 'Lead'),
  LeadController.assignLead,
);

// @route   POST /api/leads/:id/notes
// @desc    Add note to lead
// @access  Private (All authenticated users)
router.post(
  '/:id/notes',
  authenticate,
  auditLog('update', 'Lead'),
  LeadController.addNote,
);

module.exports = router;
