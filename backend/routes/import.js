const express = require('express');
const ImportController = require('../controllers/ImportController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');

const router = express.Router();

// @route   POST /api/import/upload
// @desc    Upload CSV/Excel file for import
// @access  Private (Super Admin only)
router.post(
  '/upload',
  authenticate,
  authorize('super_admin'),
  auditLog('upload', 'Import'),
  ImportController.uploadFile,
);

// @route   GET /api/import/preview/:uploadId
// @desc    Get preview of uploaded file data
// @access  Private (Super Admin only)
router.get(
  '/preview/:uploadId',
  authenticate,
  authorize('super_admin'),
  ImportController.getFilePreview,
);

// @route   GET /api/import/headers/:uploadId
// @desc    Get file headers for field mapping
// @access  Private (Super Admin only)
router.get(
  '/headers/:uploadId',
  authenticate,
  authorize('super_admin'),
  ImportController.getFileHeaders,
);

// @route   POST /api/import/validate
// @desc    Validate import data with field mapping
// @access  Private (Super Admin only)
router.post(
  '/validate',
  authenticate,
  authorize('super_admin'),
  ImportController.validateImportData,
);

// @route   POST /api/import/execute
// @desc    Execute the import of validated lead records
// @access  Private (Super Admin only)
router.post(
  '/execute',
  authenticate,
  authorize('super_admin'),
  auditLog('import', 'Lead'),
  ImportController.executeImport,
);

// @route   POST /api/import/save
// @desc    Save imported data without assignment for manual assignment
// @access  Private (Super Admin only)
router.post(
  '/save',
  authenticate,
  authorize('super_admin'),
  auditLog('save_import', 'Lead'),
  ImportController.saveImportedData,
);

// @route   POST /api/import/verify-duplicates
// @desc    Verify duplicate leads (by phone) before saving and provide CSV
// @access  Private (Super Admin only)
router.post(
  '/verify-duplicates',
  authenticate,
  authorize('super_admin'),
  auditLog('verify_duplicates', 'Lead'),
  ImportController.verifyDuplicates,
);

// @route   GET /api/import/download/:file
// @desc    Download generated CSV files
// @access  Private (Super Admin only)
router.get(
  '/download/:file',
  authenticate,
  authorize('super_admin'),
  ImportController.downloadCsvFile,
);

// @route   GET /api/import/unassigned
// @desc    Get unassigned leads for manual assignment
// @access  Private (Super Admin only)
router.get(
  '/unassigned',
  authenticate,
  authorize('super_admin'),
  ImportController.getUnassignedLeads,
);

// @route   POST /api/import/assign
// @desc    Manually assign leads to branches
// @access  Private (Super Admin only)
router.post(
  '/assign',
  authenticate,
  authorize('super_admin'),
  auditLog('manual_assign', 'Lead'),
  ImportController.manualAssignLeads,
);

module.exports = router;
