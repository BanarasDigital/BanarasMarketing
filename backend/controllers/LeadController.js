const { Lead, User, Branch, AuditLog } = require('../models');
const {
  validateLeadInput,
  createSafeSearchQuery,
} = require('../utils/validation');

class LeadController {
  // Get all leads (with filtering and pagination)
  static async getAllLeads(req, res) {
    try {
      const {
        page = 1,
        limit = 10,
        status,
        leadSource,
        segment,
        assignedTo,
        branch,
        priority,
        search,
        dateFrom,
        dateTo,
        followUpDue,
      } = req.query;

      // Build query based on user role
      let query = { isActive: true };

      // Role-based filtering
      if (req.user.role === 'sales_user') {
        // Sales users can only see their assigned leads
        query.assignedTo = req.user._id;
      } else if (req.user.role === 'branch_admin') {
        // Branch admin can see all leads in their branch
        query.branch = req.user.branch._id;
      } else if (req.user.role === 'super_admin' && branch) {
        // Super admin can filter by specific branch
        query.branch = branch;
      }

      // Additional filters
      if (status) query.status = status.toLowerCase();
      if (leadSource) query.leadSource = leadSource.toLowerCase();
      if (segment) query.segment = segment.toLowerCase();
      if (priority) query.priority = priority.toLowerCase();

      // Assignment filter (only for admin roles)
      if (assignedTo && req.user.role !== 'sales_user') {
        query.assignedTo = assignedTo;
      }

      // Search functionality (secure)
      if (search) {
        const searchQuery = createSafeSearchQuery(search, [
          'personalInfo.name',
          'personalInfo.email',
          'personalInfo.phone',
          'personalInfo.city',
        ]);
        Object.assign(query, searchQuery);
      }

      // Date range filter
      if (dateFrom || dateTo) {
        query.date = {};
        if (dateFrom) query.date.$gte = new Date(dateFrom);
        if (dateTo) query.date.$lte = new Date(dateTo);
      }

      // Follow-up due filter
      if (followUpDue === 'true') {
        const today = new Date();
        today.setHours(23, 59, 59, 999);
        query.followUpDate = { $lte: today };
        query.status = {
          $in: ['new', 'in_progress', 'interested', 'follow_up'],
        };
      }

      // Calculate pagination
      const skip = (parseInt(page) - 1) * parseInt(limit);

      // Execute query
      const [leads, total] = await Promise.all([
        Lead.find(query)
          .populate('assignedTo', 'name email')
          .populate('branch', 'name code')
          .populate('createdBy', 'name email')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(parseInt(limit)),
        Lead.countDocuments(query),
      ]);



      res.json({
        success: true,
        data: {
          leads,
          pagination: {
            current: parseInt(page),
            pages: Math.ceil(total / parseInt(limit)),
            total,
            limit: parseInt(limit),
          },
        },
      });
    } catch (error) {
      console.error('Get leads error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching leads',
      });
    }
  }

  // Get lead by ID
  static async getLeadById(req, res) {
    try {
      const lead = await Lead.findById(req.params.id)
        .populate('assignedTo', 'name email phone')
        .populate('branch', 'name code location')
        .populate('createdBy', 'name email')
        .populate('lastModifiedBy', 'name email')
        .populate('notes.addedBy', 'name email');

      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }

      res.json({
        success: true,
        data: lead,
      });
    } catch (error) {
      console.error('Get lead error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching lead',
      });
    }
  }

  // Create new lead
  static async createLead(req, res) {
    try {
      // Validate input
      const { errors, sanitized } = validateLeadInput(req.body);

      if (errors.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
      }

      // Duplicate checks
      // Primary: check by phone
      if (sanitized?.personalInfo?.phone) {
        const existingByPhone = await Lead.findOne({
          'personalInfo.phone': sanitized.personalInfo.phone,
          isActive: true,
        });

        if (existingByPhone) {
          return res.status(409).json({
            success: false,
            errorCode: 'DUPLICATE_PHONE',
            message: 'Ye number already database me hai',
            data: {
              existingLeadId: existingByPhone._id,
              existingLeadName: existingByPhone.personalInfo?.name || null,
            },
          });
        }
      }

      // Secondary: check by email
      if (sanitized?.personalInfo?.email) {
        const existingByEmail = await Lead.findOne({
          'personalInfo.email': sanitized.personalInfo.email,
          isActive: true,
        });

        if (existingByEmail) {
          return res.status(409).json({
            success: false,
            errorCode: 'DUPLICATE_EMAIL',
            message: 'Lead with this email already exists',
            data: {
              existingLeadId: existingByEmail._id,
              existingLeadName: existingByEmail.personalInfo?.name || null,
            },
          });
        }
      }

      // Set branch
      let branchId;
      if (req.user.role === 'super_admin' && req.body.branch) {
        branchId = req.body.branch;
      } else {
        branchId = req.user.branch._id;
      }

      // Validate branch
      const branch = await Branch.findById(branchId);
      if (!branch || !branch.isActive) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or inactive branch',
        });
      }

      // Create lead
      const leadData = {
        ...sanitized,
        branch: branchId,
        createdBy: req.user._id,
        lastModifiedBy: req.user._id,
      };

      // Set assignment if provided
      if (req.body.assignedTo) {
        const assignedUser = await User.findById(req.body.assignedTo);
        if (!assignedUser || !assignedUser.isActive) {
          return res.status(400).json({
            success: false,
            message: 'Invalid or inactive assigned user',
          });
        }

        // Check if assigned user belongs to the same branch
        if (assignedUser.branch?.toString() !== branchId.toString()) {
          return res.status(400).json({
            success: false,
            message: 'Assigned user must belong to the same branch',
          });
        }

        leadData.assignedTo = req.body.assignedTo;
      }

      const lead = new Lead(leadData);
      await lead.save();

      // Populate response
      await lead.populate([
        { path: 'assignedTo', select: 'name email' },
        { path: 'branch', select: 'name code' },
        { path: 'createdBy', select: 'name email' },
      ]);

      res.status(201).json({
        success: true,
        message: 'Lead created successfully',
        data: lead,
      });
    } catch (error) {
      console.error('Create lead error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while creating lead',
      });
    }
  }

  // Update lead
  static async updateLead(req, res) {
    try {
      const lead = await Lead.findById(req.params.id);

      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }

      // Define allowed fields based on user role
      let allowedFields;
      if (req.user.role === 'sales_user') {
        // Sales users can only update status, priority, notes, and follow-up date
        allowedFields = ['status', 'priority', 'followUpDate', 'tags'];
      } else {
        // Admin roles can update most fields
        allowedFields = [
          'personalInfo',
          'leadSource',
          'segment',
          'investmentSize',
          'status',
          'priority',
          'assignedTo',
          'followUpDate',
          'tags',
        ];
      }

      const updates = {};
      allowedFields.forEach(field => {
        if (req.body[field] !== undefined) {
          updates[field] = req.body[field];
        }
      });

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No valid fields to update',
        });
      }

      // Validate updates
      console.log('Update data received:', JSON.stringify(updates, null, 2));
      const { errors, sanitized } = validateLeadInput(updates);

      if (errors.length > 0) {
        console.error('Validation errors:', errors);
        console.error('Original updates data:', JSON.stringify(updates, null, 2));
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
      }

      // Check for duplicate email or phone if being updated
      if (sanitized.personalInfo?.email || sanitized.personalInfo?.phone) {
        const duplicateQuery = {
          _id: { $ne: lead._id },
          isActive: true,
          $or: [],
        };

        if (sanitized.personalInfo.email) {
          duplicateQuery.$or.push({
            'personalInfo.email': sanitized.personalInfo.email,
          });
        }
        if (sanitized.personalInfo.phone) {
          duplicateQuery.$or.push({
            'personalInfo.phone': sanitized.personalInfo.phone,
          });
        }

        const existingLead = await Lead.findOne(duplicateQuery);
        if (existingLead) {
          return res.status(400).json({
            success: false,
            message: 'Lead with this email or phone already exists',
          });
        }
      }

      // Validate assignment if being updated
      if (sanitized.assignedTo) {
        const assignedUser = await User.findById(sanitized.assignedTo);
        if (!assignedUser || !assignedUser.isActive) {
          return res.status(400).json({
            success: false,
            message: 'Invalid or inactive assigned user',
          });
        }

        // Check if assigned user belongs to the same branch
        if (assignedUser.branch?.toString() !== lead.branch.toString()) {
          return res.status(400).json({
            success: false,
            message: 'Assigned user must belong to the same branch',
          });
        }
      }

      // Store old values for audit log
      const oldValues = {};
      Object.keys(sanitized).forEach(key => {
        oldValues[key] = lead[key];
      });

      // Update lead
      sanitized.lastModifiedBy = req.user._id;

      const updatedLead = await Lead.findByIdAndUpdate(
        req.params.id,
        sanitized,
        { new: true, runValidators: true },
      ).populate([
        { path: 'assignedTo', select: 'name email' },
        { path: 'branch', select: 'name code' },
        { path: 'lastModifiedBy', select: 'name email' },
      ]);

      res.json({
        success: true,
        message: 'Lead updated successfully',
        data: updatedLead,
      });
    } catch (error) {
      console.error('Update lead error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while updating lead',
      });
    }
  }

  // Delete/Deactivate lead
  static async deleteLead(req, res) {
    try {
      const lead = await Lead.findById(req.params.id);

      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }

      // Branch admin can only delete leads in their branch
      if (
        req.user.role === 'branch_admin' &&
        lead.branch.toString() !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot delete leads from other branches',
        });
      }

      // Soft delete by deactivating
      lead.isActive = false;
      lead.lastModifiedBy = req.user._id;
      await lead.save();

      res.json({
        success: true,
        message: 'Lead deleted successfully',
      });
    } catch (error) {
      console.error('Delete lead error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while deleting lead',
      });
    }
  }

  // Update lead status
  static async updateLeadStatus(req, res) {
    try {
      const { status, conversionValue } = req.body;

      if (!status) {
        return res.status(400).json({
          success: false,
          message: 'Status is required',
        });
      }

      const validStatuses = [
        'new',
        'in_progress',
        'interested',
        'not_interested',
        'follow_up',
        'converted',
        'dropped',
      ];
      if (!validStatuses.includes(status.toLowerCase())) {
        return res.status(400).json({
          success: false,
          message: 'Invalid status',
        });
      }

      const lead = await Lead.findById(req.params.id);

      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }

      const oldStatus = lead.status;

      // Update status using the model method
      await lead.updateStatus(status.toLowerCase(), req.user._id);

      // Set conversion value if status is converted
      if (status.toLowerCase() === 'converted' && conversionValue) {
        lead.conversionValue = parseFloat(conversionValue);
        await lead.save();
      }

      // Log status change
      await AuditLog.logAction({
        action: 'status_change',
        entityType: 'Lead',
        entityId: lead._id,
        performedBy: req.user._id,
        details: {
          description: `Lead status changed from ${oldStatus} to ${status}`,
          oldValues: { status: oldStatus },
          newValues: { status: status.toLowerCase() },
          metadata: {
            leadName: lead.personalInfo.name,
            leadEmail: lead.personalInfo.email,
            conversionValue: conversionValue || null,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'business',
      });

      await lead.populate([
        { path: 'assignedTo', select: 'name email' },
        { path: 'branch', select: 'name code' },
      ]);

      res.json({
        success: true,
        message: 'Lead status updated successfully',
        data: lead,
      });
    } catch (error) {
      console.error('Update lead status error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while updating lead status',
      });
    }
  }

  // Assign lead to user
  static async assignLead(req, res) {
    try {
      const { assignedTo } = req.body;

      if (!assignedTo) {
        return res.status(400).json({
          success: false,
          message: 'Assigned user ID is required',
        });
      }

      const lead = await Lead.findById(req.params.id);

      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }

      // Branch admin can only assign leads in their branch
      if (
        req.user.role === 'branch_admin' &&
        lead.branch.toString() !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot assign leads from other branches',
        });
      }

      // Validate assigned user
      const assignedUser = await User.findById(assignedTo);
      if (!assignedUser || !assignedUser.isActive) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or inactive assigned user',
        });
      }

      // Check if assigned user belongs to the same branch
      if (assignedUser.branch?.toString() !== lead.branch.toString()) {
        return res.status(400).json({
          success: false,
          message: 'Assigned user must belong to the same branch',
        });
      }

      const oldAssignedTo = lead.assignedTo;

      // Assign lead using the model method
      await lead.assignTo(assignedTo, req.user._id);

      // Log assignment
      await AuditLog.logAction({
        action: 'assign',
        entityType: 'Lead',
        entityId: lead._id,
        performedBy: req.user._id,
        details: {
          description: `Lead assigned to ${assignedUser.name}`,
          oldValues: { assignedTo: oldAssignedTo },
          newValues: { assignedTo: assignedTo },
          metadata: {
            leadName: lead.personalInfo.name,
            leadEmail: lead.personalInfo.email,
            assignedUserName: assignedUser.name,
            assignedUserEmail: assignedUser.email,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'business',
      });

      await lead.populate([
        { path: 'assignedTo', select: 'name email' },
        { path: 'branch', select: 'name code' },
      ]);

      res.json({
        success: true,
        message: 'Lead assigned successfully',
        data: lead,
      });
    } catch (error) {
      console.error('Assign lead error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while assigning lead',
      });
    }
  }

  // Add note to lead
  static async addNote(req, res) {
    try {
      const { content, type = 'general' } = req.body;

      if (!content || content.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Note content is required',
        });
      }

      if (content.length > 1000) {
        return res.status(400).json({
          success: false,
          message: 'Note content cannot exceed 1000 characters',
        });
      }

      const validTypes = [
        'general',
        'follow_up',
        'meeting',
        'call',
        'email',
        'important',
      ];
      if (!validTypes.includes(type)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid note type',
        });
      }

      const lead = await Lead.findById(req.params.id);

      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }

      // Add note using the model method
      await lead.addNote(content.trim(), req.user._id, type);

      await lead.populate([
        { path: 'assignedTo', select: 'name email' },
        { path: 'branch', select: 'name code' },
        { path: 'notes.addedBy', select: 'name email' },
      ]);

      res.json({
        success: true,
        message: 'Note added successfully',
        data: lead,
      });
    } catch (error) {
      console.error('Add note error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while adding note',
      });
    }
  }

  // Get leads with follow-up due
  static async getFollowUpDueLeads(req, res) {
    try {
      // Get leads with follow-up dates (including future dates for upcoming follow-ups)
      let query = {
        followUpDate: { $exists: true, $ne: null },
        status: { $in: ['new', 'in_progress', 'interested', 'follow_up'] },
        isActive: true,
      };

      // Role-based filtering
      if (req.user.role === 'sales_user') {
        query.assignedTo = req.user._id;
      } else if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      }

      const leads = await Lead.find(query)
        .populate('assignedTo', 'name email')
        .populate('branch', 'name code')
        .sort({ followUpDate: 1 })
        .limit(50);

      res.json({
        success: true,
        data: leads,
      });
    } catch (error) {
      console.error('Get follow-up due leads error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching follow-up due leads',
      });
    }
  }
}

module.exports = LeadController;