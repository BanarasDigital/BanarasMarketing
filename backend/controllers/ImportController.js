const { Lead, Branch, AuditLog } = require('../models');
const { cleanupFile, getFileInfo } = require('../utils/fileUpload');
const {
  previewFileData,
  processFile,
  mapFieldsToLeadSchema,
  validateMappedData,
  getFileHeaders,
} = require('../utils/fileProcessor');

class ImportController {
  // Upload CSV/Excel file for import
  static async uploadFile(req, res) {
    try {
      const fileInfo = getFileInfo(req.file);

      // Get file preview
      const preview = await previewFileData(req.file.path, 10);

      // Log file upload
      await AuditLog.logAction({
        action: 'file_upload',
        entityType: 'System',
        performedBy: req.user._id,
        details: {
          description: `Uploaded file for import: ${fileInfo.originalName}`,
          metadata: {
            filename: fileInfo.filename,
            originalName: fileInfo.originalName,
            size: fileInfo.size,
            totalRows: preview.totalRows,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'data',
      });

      res.json({
        success: true,
        message: 'File uploaded successfully',
        data: {
          fileInfo,
          preview,
          uploadId: fileInfo.filename, // Use filename as upload ID
        },
      });
    } catch (error) {
      // Clean up file if there was an error
      if (req.file) {
        cleanupFile(req.file.path);
      }

      console.error('File upload error:', error);
      res.status(400).json({
        success: false,
        message: error.message || 'Error uploading file',
      });
    }
  }

  // Get preview of uploaded file
  static async getFilePreview(req, res) {
    try {
      const { uploadId } = req.params;
      const { maxRows = 10 } = req.query;

      const filePath = `uploads/${uploadId}`;

      // Check if file exists
      const fs = require('fs');
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({
          success: false,
          message: 'File not found',
        });
      }

      const preview = await previewFileData(filePath, parseInt(maxRows));

      res.json({
        success: true,
        data: preview,
      });
    } catch (error) {
      console.error('File preview error:', error);
      res.status(400).json({
        success: false,
        message: error.message || 'Error previewing file',
      });
    }
  }

  // Get file headers for field mapping
  static async getFileHeaders(req, res) {
    try {
      const { uploadId } = req.params;
      const filePath = `uploads/${uploadId}`;

      // Check if file exists
      const fs = require('fs');
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({
          success: false,
          message: 'File not found',
        });
      }

      const headers = await getFileHeaders(filePath);

      // Suggest field mappings based on header names
      const suggestedMappings = ImportController.suggestFieldMappings(headers);

      res.json({
        success: true,
        data: {
          headers,
          suggestedMappings,
          availableFields: ImportController.getAvailableLeadFields(),
        },
      });
    } catch (error) {
      console.error('Get headers error:', error);
      res.status(400).json({
        success: false,
        message: error.message || 'Error getting file headers',
      });
    }
  }

  // Validate import data with field mapping
  static async validateImportData(req, res) {
    try {
      const { uploadId, fieldMapping, branch } = req.body;

      if (!uploadId) {
        return res.status(400).json({
          success: false,
          message: 'Upload ID is required',
        });
      }

      if (!fieldMapping) {
        return res.status(400).json({
          success: false,
          message: 'Field mapping is required',
        });
      }

      if (!branch) {
        return res.status(400).json({
          success: false,
          message: 'Branch is required',
        });
      }

      const filePath = `uploads/${uploadId}`;

      // Check if file exists
      const fs = require('fs');
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({
          success: false,
          message: 'File not found',
        });
      }

      // Validate branch
      const branchDoc = await Branch.findById(branch);
      if (!branchDoc || !branchDoc.isActive) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or inactive branch',
        });
      }

      // Process file
      const fileResult = await processFile(filePath);

      if (!fileResult.success) {
        return res.status(400).json({
          success: false,
          message: fileResult.message,
        });
      }

      // Validate and map data
      const validationResults = {
        validRecords: [],
        invalidRecords: [],
        duplicates: [],
        summary: {
          totalRows: fileResult.totalRows,
          validCount: 0,
          invalidCount: 0,
          duplicateCount: 0,
        },
      };

      // Check for existing leads (duplicates)
      const existingEmails = new Set();
      const existingPhones = new Set();

      const existingLeads = await Lead.find({
        isActive: true,
        $or: [
          {
            'personalInfo.email': {
              $in: fileResult.data
                .map(row => {
                  const mapped = mapFieldsToLeadSchema(row.data, fieldMapping);
                  return mapped.personalInfo?.email;
                })
                .filter(Boolean),
            },
          },
          {
            'personalInfo.phone': {
              $in: fileResult.data
                .map(row => {
                  const mapped = mapFieldsToLeadSchema(row.data, fieldMapping);
                  return mapped.personalInfo?.phone;
                })
                .filter(Boolean),
            },
          },
        ],
      }).select('personalInfo.email personalInfo.phone');

      existingLeads.forEach(lead => {
        if (lead.personalInfo.email)
          existingEmails.add(lead.personalInfo.email.toLowerCase());
        if (lead.personalInfo.phone)
          existingPhones.add(lead.personalInfo.phone);
      });

      // Process each row
      for (const row of fileResult.data) {
        try {
          // Map fields
          const mappedData = mapFieldsToLeadSchema(row.data, fieldMapping);
          mappedData.branch = branch;
          mappedData.createdBy = req.user._id;

          // Validate mapped data
          const { errors, sanitized } = validateMappedData(mappedData);

          if (errors.length > 0) {
            validationResults.invalidRecords.push({
              rowIndex: row.rowIndex,
              data: row.originalData,
              errors,
            });
            validationResults.summary.invalidCount++;
          } else {
            // Check for duplicates
            const email = sanitized.personalInfo?.email?.toLowerCase();
            const phone = sanitized.personalInfo?.phone;

            if (
              (email && existingEmails.has(email)) ||
              (phone && existingPhones.has(phone))
            ) {
              validationResults.duplicates.push({
                rowIndex: row.rowIndex,
                data: row.originalData,
                reason: 'Email or phone already exists',
              });
              validationResults.summary.duplicateCount++;
            } else {
              validationResults.validRecords.push({
                rowIndex: row.rowIndex,
                data: sanitized,
                originalData: row.originalData,
              });
              validationResults.summary.validCount++;

              // Add to existing sets to catch duplicates within the file
              if (email) existingEmails.add(email);
              if (phone) existingPhones.add(phone);
            }
          }
        } catch (error) {
          validationResults.invalidRecords.push({
            rowIndex: row.rowIndex,
            data: row.originalData,
            errors: [error.message],
          });
          validationResults.summary.invalidCount++;
        }
      }

      res.json({
        success: true,
        data: validationResults,
      });
    } catch (error) {
      console.error('Validation error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during validation',
      });
    }
  }

  // Execute the import after validation
  static async executeImport(req, res) {
    try {
      const { uploadId, fieldMapping, branch, validRecords } = req.body;

      if (!uploadId || !fieldMapping || !branch || !validRecords) {
        return res.status(400).json({
          success: false,
          message: 'Missing required fields',
        });
      }

      if (!Array.isArray(validRecords) || validRecords.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No valid records to import',
        });
      }

      // Validate branch
      const branchDoc = await Branch.findById(branch);
      if (!branchDoc || !branchDoc.isActive) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or inactive branch',
        });
      }

      const importResults = {
        successCount: 0,
        failureCount: 0,
        failures: [],
      };

      // Generate unique import batch ID
      const importBatch = `import-${Date.now()}-${req.user._id}`;

      // Import leads in batches to avoid memory issues
      const batchSize = 100;
      for (let i = 0; i < validRecords.length; i += batchSize) {
        const batch = validRecords.slice(i, i + batchSize);

        const leadPromises = batch.map(async record => {
          try {
            const leadData = {
              ...record.data,
              importBatch,
              createdBy: req.user._id,
              lastModifiedBy: req.user._id,
            };

            const lead = new Lead(leadData);
            await lead.save();

            importResults.successCount++;
            return { success: true, rowIndex: record.rowIndex };
          } catch (error) {
            importResults.failureCount++;
            importResults.failures.push({
              rowIndex: record.rowIndex,
              error: error.message,
              data: record.originalData,
            });
            return {
              success: false,
              rowIndex: record.rowIndex,
              error: error.message,
            };
          }
        });

        await Promise.all(leadPromises);
      }

      // Clean up uploaded file
      const filePath = `uploads/${uploadId}`;
      cleanupFile(filePath);

      // Log import completion
      await AuditLog.logAction({
        action: 'import',
        entityType: 'Lead',
        performedBy: req.user._id,
        details: {
          description: `Imported ${importResults.successCount} leads from file`,
          metadata: {
            importBatch,
            totalRecords: validRecords.length,
            successCount: importResults.successCount,
            failureCount: importResults.failureCount,
            branch: branchDoc.name,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'data',
      });

      res.json({
        success: true,
        message: `Import completed. ${importResults.successCount} leads imported successfully.`,
        data: {
          importBatch,
          results: importResults,
        },
      });
    } catch (error) {
      console.error('Import execution error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during import execution',
      });
    }
  }

  // Save imported data without assignment (for manual assignment)
  static async saveImportedData(req, res) {
    try {
      const { uploadId, fieldMapping, rows, branch } = req.body;

      // Require either an uploadId (file-based flow) or direct rows (paste flow)
      if (!uploadId && (!rows || !Array.isArray(rows) || rows.length === 0)) {
        return res.status(400).json({
          success: false,
          message: 'Upload ID or rows are required',
        });
      }

      let branchDoc;

      if (branch) {
        // Validate provided branch
        branchDoc = await Branch.findById(branch);
        if (!branchDoc || !branchDoc.isActive) {
          return res.status(400).json({
            success: false,
            message: 'Invalid or inactive branch',
          });
        }
      } else {
        // Create or find 'Unassigned' branch for manual assignment
        branchDoc = await Branch.findOne({
          name: 'Unassigned',
          code: 'UNASSIGNED',
          isActive: true,
        });

        if (!branchDoc) {
          // Create the Unassigned branch
          branchDoc = new Branch({
            name: 'Unassigned',
            code: 'UNASSIGNED',
            location: {
              city: 'System',
              state: 'System',
              country: 'System',
            },
            contact: {
              phone: '',
              email: '',
              address: 'System generated branch for unassigned leads',
            },
            settings: {
              autoAssignLeads: false,
              leadSources: [
                'fb',
                'ig',
                'google',
                'website',
                'referral',
                'cold_call',
                'linkedin',
                'twitter',
                'other',
              ],
              segments: [
                'bank_nifty_option',
                'stock_future',
                'stock_equity',
                'commodity',
                'forex',
                'crypto',
                'mutual_funds',
                'other',
              ],
            },
            createdBy: req.user._id,
          });
          await branchDoc.save();
        }
      }

      let rawRows = [];

      if (uploadId) {
        const filePath = `uploads/${uploadId}`;

        // Check if file exists
        const fs = require('fs');
        if (!fs.existsSync(filePath)) {
          return res.status(404).json({
            success: false,
            message: 'File not found',
          });
        }

        // Process file
        const fileResult = await processFile(filePath);
        if (!fileResult.success) {
          return res.status(400).json({
            success: false,
            message: fileResult.message,
          });
        }

        // fileResult.data is an array of { rowIndex, data, originalData }
        rawRows = (fileResult.data || []).map(r => r.data || {});
      } else {
        // Paste/data flow
        rawRows = rows;
      }

      // Map, validate and save rows as unassigned leads
      const savedLeads = [];
      const errors = [];

      for (let i = 0; i < rawRows.length; i++) {
        try {
          const sourceRow = rawRows[i] || {};
          const mapped = mapFieldsToLeadSchema(sourceRow, fieldMapping);

          // validateMappedData returns { errors, sanitized }
          const { errors: validationErrors, sanitized } =
            validateMappedData(mapped);
          if (validationErrors && validationErrors.length > 0) {
            errors.push({
              row: i + 1,
              error: validationErrors.join(', '),
              data: sourceRow,
            });
            continue;
          }

          const leadPayload = {
            ...(sanitized || mapped),
            status: 'unassigned',
            assignedBranch: null,
            assignedTo: null,
            source: (mapped && mapped.leadSource) || 'manual_import',
            importedBy: req.user._id,
            importedAt: new Date(),
            branch: branchDoc._id,
            createdBy: req.user._id,
            lastModifiedBy: req.user._id,
          };

          // Duplicate check on phone (primary)
          const phone = leadPayload?.personalInfo?.phone || leadPayload?.phone;
          if (phone) {
            const existing = await Lead.findOne({
              'personalInfo.phone': phone,
              isActive: true,
            });
            if (existing) {
              errors.push({
                row: i + 1,
                error: 'Duplicate phone: Ye number already database me hai',
                data: sourceRow,
              });
              continue;
            }
          }

          const lead = new Lead(leadPayload);
          await lead.save();
          savedLeads.push(lead);
        } catch (err) {
          errors.push({ row: i + 1, error: err.message, data: rawRows[i] });
        }
      }

      // Log the import action
      await AuditLog.logAction({
        action: 'save_import',
        entityType: 'Lead',
        entityId: savedLeads.length > 0 ? savedLeads[0]._id : null,
        performedBy: req.user._id,
        details: {
          description: `Saved ${savedLeads.length} leads for manual assignment`,
          metadata: {
            uploadId: uploadId || null,
            totalLeads: savedLeads.length,
            errors: errors.length,
            status: 'unassigned',
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'data',
      });

      // Clean up the uploaded file if it was a file-based flow
      if (uploadId) {
        cleanupFile(`uploads/${uploadId}`);
      }

      return res.json({
        success: true,
        message: `Successfully saved ${savedLeads.length} leads for manual assignment`,
        data: {
          savedCount: savedLeads.length,
          totalSaved: savedLeads.length,
          errors: errors.length,
          errorDetails: errors,
          leads: savedLeads.map(lead => ({
            id: lead._id,
            name: lead.personalInfo?.name || lead.name,
            email: lead.personalInfo?.email || lead.email,
            phone: lead.personalInfo?.phone || lead.phone,
            status: lead.status,
          })),
        },
      });
    } catch (error) {
      console.error('Save imported data error:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Error saving imported data',
      });
    }
  }

  // Verify duplicates for provided rows (pre-save) and generate CSV for duplicates
  static async verifyDuplicates(req, res) {
    try {
      const { rows } = req.body;

      if (!rows || !Array.isArray(rows) || rows.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Rows array is required',
        });
      }

      // Extract phones from rows
      const phones = rows
        .map(r => (r?.phone || r?.personalInfo?.phone || '').toString().trim())
        .filter(p => !!p);

      const uniquePhones = Array.from(new Set(phones));

      // Find existing leads with these phones
      const existingLeads = await Lead.find({
        'personalInfo.phone': { $in: uniquePhones },
        isActive: true,
      }).select('_id personalInfo.name personalInfo.phone personalInfo.email');

      const existingPhoneSet = new Set(
        existingLeads.map(l => (l.personalInfo?.phone || '').toString().trim()),
      );

      const duplicates = [];
      let duplicateCount = 0;

      rows.forEach((row, idx) => {
        const phone = (row?.phone || row?.personalInfo?.phone || '')
          .toString()
          .trim();
        if (phone && existingPhoneSet.has(phone)) {
          duplicateCount++;
          duplicates.push({
            rowIndex: idx + 1,
            name: row?.name || row?.personalInfo?.name || '',
            phone,
            email: row?.email || row?.personalInfo?.email || '',
            source: row?.source || row?.leadSource || '',
          });
        }
      });

      const totalCount = rows.length;
      const verifiedCount = totalCount - duplicateCount;

      // Generate CSV file for duplicates
      const header = 'rowIndex,name,phone,email,source\n';
      const csvLines = duplicates.map(d => {
        const escape = val => {
          if (val == null) return '';
          const s = String(val).replace(/"/g, '""');
          return /[",\n]/.test(s) ? `"${s}"` : s;
        };
        return [
          d.rowIndex,
          escape(d.name),
          escape(d.phone),
          escape(d.email),
          escape(d.source),
        ].join(',');
      });

      const csvContent = header + csvLines.join('\n');
      const fs = require('fs');
      const path = require('path');
      const fileName = `duplicates-${Date.now()}-${req.user._id}.csv`;
      const filePath = path.join(__dirname, '..', 'uploads', fileName);

      // Ensure uploads directory exists
      const uploadsDir = path.join(__dirname, '..', 'uploads');
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }

      fs.writeFileSync(filePath, csvContent, 'utf8');

      const csvUrl = `${req.protocol}://${req.get('host')}/import/download/${fileName}`;

      return res.json({
        success: true,
        message: 'Verification complete',
        data: {
          totalCount,
          verifiedCount,
          duplicateCount,
          duplicates,
          csvFile: fileName,
          csvUrl,
        },
      });
    } catch (error) {
      console.error('Verify duplicates error:', error);
      return res.status(500).json({
        success: false,
        message: 'Server error during duplicate verification',
      });
    }
  }

  // Download CSV file for duplicates
  static async downloadCsvFile(req, res) {
    try {
      const { file } = req.params;
      const path = require('path');
      const fs = require('fs');

      // Basic safety: only allow files starting with 'duplicates-' and ending with '.csv'
      if (!file || !/^duplicates-.*\.csv$/.test(file)) {
        return res
          .status(400)
          .json({ success: false, message: 'Invalid file name' });
      }

      const filePath = path.join('uploads', file);
      if (!fs.existsSync(filePath)) {
        return res
          .status(404)
          .json({ success: false, message: 'File not found' });
      }

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
      fs.createReadStream(filePath).pipe(res);
    } catch (error) {
      console.error('Download CSV error:', error);
      return res
        .status(500)
        .json({
          success: false,
          message: 'Server error while downloading CSV',
        });
    }
  }
  // Manual assignment of leads to branches
  static async manualAssignLeads(req, res) {
    try {
      const { leadIds, branchId } = req.body;

      if (!leadIds || !Array.isArray(leadIds) || leadIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Lead IDs array is required',
        });
      }

      if (!branchId) {
        return res.status(400).json({
          success: false,
          message: 'Branch ID is required',
        });
      }

      // Verify branch exists
      const branch = await Branch.findById(branchId);
      if (!branch) {
        return res.status(404).json({
          success: false,
          message: 'Branch not found',
        });
      }

      // Find the "Unassigned" branch
      const unassignedBranch = await Branch.findOne({
        name: 'Unassigned',
        code: 'UNASSIGNED',
        isActive: true,
      });

      // Build query to find leads that are either:
      // 1. Have status 'unassigned' OR
      // 2. Are in the "Unassigned" branch
      let leadQuery = {
        _id: { $in: leadIds },
      };

      if (unassignedBranch) {
        leadQuery.$or = [
          { status: 'unassigned' },
          { branch: unassignedBranch._id },
        ];
      } else {
        // Fallback to original behavior
        leadQuery.status = 'unassigned';
      }

      // Find leads that can be assigned
      const leads = await Lead.find(leadQuery);

      if (leads.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'No assignable leads found with provided IDs',
        });
      }

      // Update leads with branch assignment
      const updatedLeads = [];
      const errors = [];

      for (const lead of leads) {
        try {
          // Update branch assignment
          lead.branch = branchId;
          lead.assignedBranch = branchId;
          lead.status = 'new';
          lead.assignedAt = new Date();
          lead.assignedBy = req.user._id;

          await lead.save();
          updatedLeads.push(lead);
        } catch (error) {
          console.error(`Error assigning lead ${lead._id}:`, error);
          errors.push({
            leadId: lead._id,
            error: error.message,
          });
        }
      }

      // Log the assignment action
      await AuditLog.logAction({
        action: 'manual_lead_assignment',
        entityType: 'Lead',
        performedBy: req.user._id,
        details: {
          description: `Manually assigned ${updatedLeads.length} leads to branch ${branch.name}`,
          metadata: {
            branchId,
            branchName: branch.name,
            totalAssigned: updatedLeads.length,
            errors: errors.length,
            leadIds: updatedLeads.map(lead => lead._id),
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'assignment',
      });

      res.json({
        success: true,
        message: `Successfully assigned ${updatedLeads.length} leads to ${branch.name}`,
        data: {
          totalAssigned: updatedLeads.length,
          errors: errors.length,
          errorDetails: errors,
          branch: {
            id: branch._id,
            name: branch.name,
            location: branch.location,
          },
          assignedLeads: updatedLeads.map(lead => ({
            id: lead._id,
            name: lead.name,
            email: lead.email,
            phone: lead.phone,
            status: lead.status,
          })),
        },
      });
    } catch (error) {
      console.error('Manual assign leads error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Error assigning leads manually',
      });
    }
  }

  // Get unassigned leads for manual assignment
  static async getUnassignedLeads(req, res) {
    try {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 50;
      const skip = (page - 1) * limit;

      // Find the "Unassigned" branch
      const unassignedBranch = await Branch.findOne({
        name: 'Unassigned',
        code: 'UNASSIGNED',
        isActive: true,
      });

      // Build query to get leads that are either:
      // 1. Have status 'unassigned' OR
      // 2. Are in the "Unassigned" branch
      let query = {};

      if (unassignedBranch) {
        query = {
          $or: [{ status: 'unassigned' }, { branch: unassignedBranch._id }],
        };
      } else {
        // Fallback to original behavior if no Unassigned branch exists
        query = { status: 'unassigned' };
      }

      // Get unassigned leads
      const leads = await Lead.find(query)
        .populate('createdBy', 'name email')
        .populate('branch', 'name code')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit);

      const totalLeads = await Lead.countDocuments(query);

      res.json({
        success: true,
        data: {
          leads: leads.map(lead => ({
            id: lead._id,
            name: lead.personalInfo?.name || 'N/A',
            email: lead.personalInfo?.email || 'N/A',
            phone: lead.personalInfo?.phone || 'N/A',
            city: lead.personalInfo?.city || 'N/A',
            state: lead.personalInfo?.state || 'N/A',
            leadSource: lead.leadSource || 'N/A',
            segment: lead.segment || 'N/A',
            status: lead.status || 'N/A',
            branch: lead.branch?.name || 'N/A',
            createdAt: lead.createdAt,
            importedBy: lead.createdBy,
          })),
          pagination: {
            currentPage: page,
            totalPages: Math.ceil(totalLeads / limit),
            totalLeads,
            hasNext: page < Math.ceil(totalLeads / limit),
            hasPrev: page > 1,
          },
        },
      });
    } catch (error) {
      console.error('Get unassigned leads error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Error fetching unassigned leads',
      });
    }
  }

  // Clean up uploaded file
  static async cleanupFile(req, res) {
    try {
      const { uploadId } = req.params;
      const filePath = `uploads/${uploadId}`;

      cleanupFile(filePath);

      res.json({
        success: true,
        message: 'File cleaned up successfully',
      });
    } catch (error) {
      console.error('Cleanup error:', error);
      res.status(500).json({
        success: false,
        message: 'Error cleaning up file',
      });
    }
  }

  // Helper function to suggest field mappings
  static suggestFieldMappings(headers) {
    const suggestions = {};

    const mappingRules = {
      name: ['name', 'full_name', 'customer_name', 'lead_name', 'client_name'],
      email: ['email', 'email_address', 'mail', 'e_mail'],
      phone: [
        'phone',
        'mobile',
        'contact',
        'phone_number',
        'mobile_number',
        'cell',
      ],
      city: ['city', 'location', 'place'],
      state: ['state', 'province', 'region'],
      leadSource: ['lead_source', 'source', 'channel', 'origin'],
      segment: ['segment', 'category', 'product', 'service'],
      investmentAmount: [
        'investment_amount',
        'amount',
        'budget',
        'investment_size',
      ],
    };

    headers.forEach(header => {
      const normalizedHeader = header.toLowerCase().replace(/\s+/g, '_');

      Object.keys(mappingRules).forEach(field => {
        if (mappingRules[field].some(rule => normalizedHeader.includes(rule))) {
          suggestions[normalizedHeader] = field;
        }
      });
    });

    return suggestions;
  }

  // Helper function to get available lead fields
  static getAvailableLeadFields() {
    return {
      personalInfo: [
        { key: 'name', label: 'Name', required: true },
        { key: 'email', label: 'Email', required: false },
        { key: 'phone', label: 'Phone', required: true },
        { key: 'alternatePhone', label: 'Alternate Phone', required: false },
        { key: 'city', label: 'City', required: false },
        { key: 'state', label: 'State', required: false },
        { key: 'country', label: 'Country', required: false },
        { key: 'pincode', label: 'Pincode', required: false },
      ],
      leadInfo: [
        { key: 'leadSource', label: 'Lead Source', required: true },
        { key: 'segment', label: 'Segment', required: true },
        { key: 'status', label: 'Status', required: false },
        { key: 'priority', label: 'Priority', required: false },
      ],
      investment: [
        {
          key: 'investmentAmount',
          label: 'Investment Amount',
          required: false,
        },
        {
          key: 'investmentCurrency',
          label: 'Investment Currency',
          required: false,
        },
        {
          key: 'investmentRemark',
          label: 'Investment Remark',
          required: false,
        },
      ],
      dates: [
        { key: 'date', label: 'Lead Date', required: false },
        { key: 'followUpDate', label: 'Follow Up Date', required: false },
      ],
    };
  }
}

module.exports = ImportController;
