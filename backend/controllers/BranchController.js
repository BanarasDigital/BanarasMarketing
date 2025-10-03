const { Branch, User, Lead, AuditLog } = require('../models');
const {
  validateBranchInput,
  createSafeSearchQuery,
  escapeRegex,
} = require('../utils/validation');

class BranchController {
  // Get all branches (with filtering and pagination)
  static async getAllBranches(req, res) {
    try {
      const { page = 1, limit = 10, isActive, search, city, state } = req.query;

      // Build query
      let query = {};

      // Role-based filtering
      if (req.user.role === 'branch_admin') {
        // Branch admin can only see their own branch
        query._id = req.user.branch._id;
      }

      // Additional filters
      if (isActive !== undefined) query.isActive = isActive === 'true';

      // Search functionality (secure)
      if (search) {
        const searchQuery = createSafeSearchQuery(search, ['name', 'code']);
        Object.assign(query, searchQuery);
      }

      // Location filters (secure)
      if (city)
        query['location.city'] = { $regex: escapeRegex(city), $options: 'i' };
      if (state)
        query['location.state'] = { $regex: escapeRegex(state), $options: 'i' };

      // Calculate pagination
      const skip = (parseInt(page) - 1) * parseInt(limit);

      // Execute query
      const [branches, total] = await Promise.all([
        Branch.find(query)
          .populate('branchAdmin', 'name email')
          .populate('createdBy', 'name email')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(parseInt(limit)),
        Branch.countDocuments(query),
      ]);

      // Update statistics for each branch
      const branchesWithStats = await Promise.all(
        branches.map(async branch => {
          await branch.updateStatistics();
          return branch;
        }),
      );

      res.json({
        success: true,
        data: {
          branches: branchesWithStats,
          pagination: {
            current: parseInt(page),
            pages: Math.ceil(total / parseInt(limit)),
            total,
            limit: parseInt(limit),
          },
        },
      });
    } catch (error) {
      console.error('Get branches error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching branches',
      });
    }
  }

  // Get branch by ID
  static async getBranchById(req, res) {
    try {
      const branch = await Branch.findById(req.params.id)
        .populate('branchAdmin', 'name email phone')
        .populate('createdBy', 'name email');

      if (!branch) {
        return res.status(404).json({
          success: false,
          message: 'Branch not found',
        });
      }

      // Branch admin can only view their own branch
      if (
        req.user.role === 'branch_admin' &&
        branch._id.toString() !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot view other branches',
        });
      }

      res.json({
        success: true,
        data: branch,
      });
    } catch (error) {
      console.error('Get branch error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching branch',
      });
    }
  }

  // Create new branch
  static async createBranch(req, res) {
    try {
      // Validate input
      const { errors, sanitized } = validateBranchInput(req.body);

      if (errors.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
      }

      // Check if branch code already exists (only if code is provided)
      if (sanitized.code) {
        const existingBranch = await Branch.findOne({ code: sanitized.code });
        if (existingBranch) {
          return res.status(400).json({
            success: false,
            message: 'Branch code already exists',
          });
        }
      }

      // Check if branch name already exists
      const existingName = await Branch.findOne({ name: sanitized.name });
      if (existingName) {
        return res.status(400).json({
          success: false,
          message: 'Branch name already exists',
        });
      }

      // Create branch
      const branchData = {
        ...sanitized,
        createdBy: req.user._id,
      };

      if (req.body.branchAdmin) {
        // Validate branch admin
        const branchAdmin = await User.findById(req.body.branchAdmin);
        if (!branchAdmin) {
          return res.status(400).json({
            success: false,
            message: 'Branch admin not found',
          });
        }

        if (branchAdmin.role !== 'branch_admin') {
          return res.status(400).json({
            success: false,
            message: 'Selected user is not a branch admin',
          });
        }

        branchData.branchAdmin = req.body.branchAdmin;
      }

      const branch = new Branch(branchData);
      await branch.save();

      // Update branch admin's branch reference if assigned
      if (req.body.branchAdmin) {
        await User.findByIdAndUpdate(req.body.branchAdmin, {
          branch: branch._id,
        });
      }

      // Populate response
      await branch.populate('branchAdmin', 'name email');

      res.status(201).json({
        success: true,
        message: 'Branch created successfully',
        data: branch,
      });
    } catch (error) {
      console.error('Create branch error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while creating branch',
      });
    }
  }

  // Update branch
  static async updateBranch(req, res) {
    try {
      const branch = await Branch.findById(req.params.id);

      if (!branch) {
        return res.status(404).json({
          success: false,
          message: 'Branch not found',
        });
      }

      // Validate input
      const allowedFields = [
        'name',
        'code',
        'location',
        'contact',
        'branchAdmin',
        'isActive',
        'settings',
      ];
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
      const { errors, sanitized } = validateBranchInput(updates);

      if (errors.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
      }

      // Check for uniqueness if code or name is being updated
      if (sanitized.code && sanitized.code !== branch.code) {
        const existingCode = await Branch.findOne({
          code: sanitized.code,
          _id: { $ne: branch._id },
        });

        if (existingCode) {
          return res.status(400).json({
            success: false,
            message: 'Branch code already exists',
          });
        }
      }

      if (sanitized.name && sanitized.name !== branch.name) {
        const existingName = await Branch.findOne({
          name: sanitized.name,
          _id: { $ne: branch._id },
        });

        if (existingName) {
          return res.status(400).json({
            success: false,
            message: 'Branch name already exists',
          });
        }
      }

      // Validate branch admin if being updated
      if (req.body.branchAdmin) {
        const branchAdmin = await User.findById(req.body.branchAdmin);
        if (!branchAdmin) {
          return res.status(400).json({
            success: false,
            message: 'Branch admin not found',
          });
        }

        if (branchAdmin.role !== 'branch_admin') {
          return res.status(400).json({
            success: false,
            message: 'Selected user is not a branch admin',
          });
        }

        sanitized.branchAdmin = req.body.branchAdmin;
      }

      // Store old values for audit log
      const oldValues = {};
      Object.keys(sanitized).forEach(key => {
        oldValues[key] = branch[key];
      });

      // Update branch
      const updatedBranch = await Branch.findByIdAndUpdate(
        req.params.id,
        sanitized,
        { new: true, runValidators: true },
      ).populate('branchAdmin', 'name email');

      // Update branch admin's branch reference if changed
      if (
        req.body.branchAdmin &&
        req.body.branchAdmin !== branch.branchAdmin?.toString()
      ) {
        // Remove old branch admin's branch reference
        if (branch.branchAdmin) {
          await User.findByIdAndUpdate(branch.branchAdmin, {
            $unset: { branch: 1 },
          });
        }

        // Set new branch admin's branch reference
        await User.findByIdAndUpdate(req.body.branchAdmin, {
          branch: branch._id,
        });
      }

      res.json({
        success: true,
        message: 'Branch updated successfully',
        data: updatedBranch,
      });
    } catch (error) {
      console.error('Update branch error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while updating branch',
      });
    }
  }

  // Delete/Deactivate branch
  static async deleteBranch(req, res) {
    try {
      const branch = await Branch.findById(req.params.id);

      if (!branch) {
        return res.status(404).json({
          success: false,
          message: 'Branch not found',
        });
      }

      // Check if branch has active users
      const activeUsers = await User.countDocuments({
        branch: branch._id,
        isActive: true,
      });

      if (activeUsers > 0) {
        return res.status(400).json({
          success: false,
          message: `Cannot delete branch. It has ${activeUsers} active user(s). Please deactivate users first.`,
        });
      }

      // Check if branch has leads
      const leadsCount = await Lead.countDocuments({
        branch: branch._id,
        isActive: true,
      });

      if (leadsCount > 0) {
        return res.status(400).json({
          success: false,
          message: `Cannot delete branch. It has ${leadsCount} active lead(s). Please transfer or archive leads first.`,
        });
      }

      // Soft delete by deactivating
      branch.isActive = false;
      await branch.save();

      res.json({
        success: true,
        message: 'Branch deactivated successfully',
      });
    } catch (error) {
      console.error('Delete branch error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while deleting branch',
      });
    }
  }

  // Get users in a branch
  static async getBranchUsers(req, res) {
    try {
      const { id } = req.params;

      // Branch admin can only view their own branch users
      if (
        req.user.role === 'branch_admin' &&
        id !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot view users from other branches',
        });
      }

      const branch = await Branch.findById(id);

      if (!branch) {
        return res.status(404).json({
          success: false,
          message: 'Branch not found',
        });
      }

      const users = await User.find({
        branch: id,
        isActive: true,
      })
        .select('-password')
        .sort({ name: 1 });

      res.json({
        success: true,
        data: users,
      });
    } catch (error) {
      console.error('Get branch users error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching branch users',
      });
    }
  }

  // Get leads in a branch
  static async getBranchLeads(req, res) {
    try {
      const { id } = req.params;
      const { page = 1, limit = 10, status, assignedTo } = req.query;

      // Branch admin can only view their own branch leads
      if (
        req.user.role === 'branch_admin' &&
        id !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot view leads from other branches',
        });
      }

      const branch = await Branch.findById(id);

      if (!branch) {
        return res.status(404).json({
          success: false,
          message: 'Branch not found',
        });
      }

      // Build query
      let query = { branch: id, isActive: true };

      if (status) query.status = status.toLowerCase();
      if (assignedTo) query.assignedTo = assignedTo;

      // Calculate pagination
      const skip = (parseInt(page) - 1) * parseInt(limit);

      // Execute query
      const [leads, total] = await Promise.all([
        Lead.find(query)
          .populate('assignedTo', 'name email')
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
      console.error('Get branch leads error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching branch leads',
      });
    }
  }

  // Get branch statistics
  static async getBranchStatistics(req, res) {
    try {
      const { id } = req.params;

      // Branch admin can only view their own branch statistics
      if (
        req.user.role === 'branch_admin' &&
        id !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot view other branch statistics',
        });
      }

      const branch = await Branch.findById(id);

      if (!branch) {
        return res.status(404).json({
          success: false,
          message: 'Branch not found',
        });
      }

      // Update and get statistics
      await branch.updateStatistics();

      // Get additional statistics
      const [
        leadsByStatus,
        leadsBySource,
        leadsBySegment,
        recentLeads,
        topPerformers,
      ] = await Promise.all([
        // Leads by status
        Lead.aggregate([
          { $match: { branch: branch._id, isActive: true } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),

        // Leads by source
        Lead.aggregate([
          { $match: { branch: branch._id, isActive: true } },
          { $group: { _id: '$leadSource', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),

        // Leads by segment
        Lead.aggregate([
          { $match: { branch: branch._id, isActive: true } },
          { $group: { _id: '$segment', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),

        // Recent leads (last 7 days)
        Lead.countDocuments({
          branch: branch._id,
          isActive: true,
          createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        }),

        // Top performing sales users
        Lead.aggregate([
          {
            $match: {
              branch: branch._id,
              isActive: true,
              status: 'converted',
              assignedTo: { $exists: true },
            },
          },
          { $group: { _id: '$assignedTo', conversions: { $sum: 1 } } },
          { $sort: { conversions: -1 } },
          { $limit: 5 },
          {
            $lookup: {
              from: 'users',
              localField: '_id',
              foreignField: '_id',
              as: 'user',
            },
          },
          { $unwind: '$user' },
          {
            $project: {
              _id: 1,
              conversions: 1,
              name: '$user.name',
              email: '$user.email',
            },
          },
        ]),
      ]);

      // Get team statistics
      const totalUsers = await User.countDocuments({ branch: branch._id });
      const activeUsers = await User.countDocuments({ 
        branch: branch._id, 
        isActive: true 
      });

      console.log('Branch Statistics Debug:', {
        branchId: branch._id,
        totalUsers,
        activeUsers,
        branchName: branch.name
      });

      const statistics = {
        basic: branch.statistics,
        conversionRate: branch.conversionRate,
        activeUsers,
        totalUsers,
        leadsByStatus,
        leadsBySource,
        leadsBySegment,
        recentLeads,
        topPerformers,
      };

      res.json({
        success: true,
        data: statistics,
      });
    } catch (error) {
      console.error('Get branch statistics error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching branch statistics',
      });
    }
  }

  // Activate branch
  static async activateBranch(req, res) {
    try {
      const branch = await Branch.findByIdAndUpdate(
        req.params.id,
        { isActive: true },
        { new: true },
      ).populate('branchAdmin', 'name email');

      if (!branch) {
        return res.status(404).json({
          success: false,
          message: 'Branch not found',
        });
      }

      res.json({
        success: true,
        message: 'Branch activated successfully',
        data: branch,
      });
    } catch (error) {
      console.error('Activate branch error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while activating branch',
      });
    }
  }
}

module.exports = BranchController;
