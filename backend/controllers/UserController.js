const { User, Branch, AuditLog } = require('../models');
const {
  validateUserInput,
  createSafeSearchQuery,
} = require('../utils/validation');
const {
  catchAsync,
  AppError,
  ValidationError,
  NotFoundError,
  AuthorizationError,
} = require('../middleware/errorHandler');

class UserController {
  // Get all users (with filtering and pagination)
  static getAllUsers = catchAsync(async (req, res) => {
      const {
        page = 1,
        limit = 10,
        role,
        branch,
        isActive,
        search,
      } = req.query;

      // Build query
      let query = {};

      // Role-based filtering
      if (req.user.role === 'branch_admin') {
        // Branch admin can only see users in their branch
        query.branch = req.user.branch._id;
      } else if (branch && branch !== 'undefined' && branch !== 'null') {
        // Super admin can filter by specific branch (exclude invalid values)
        query.branch = branch;
      }

      // Additional filters
      if (role) query.role = role;
      if (isActive !== undefined) query.isActive = isActive === 'true';

      // Search functionality (secure)
      if (search) {
        const searchQuery = createSafeSearchQuery(search, ['name', 'email']);
        Object.assign(query, searchQuery);
      }

      // Calculate pagination
      const skip = (parseInt(page) - 1) * parseInt(limit);

      // Execute query
      const [users, total] = await Promise.all([
        User.find(query)
          .populate('branch', 'name code location')
          .populate('createdBy', 'name email')
          .select('-password')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(parseInt(limit)),
        User.countDocuments(query),
      ]);

      res.json({
        success: true,
        data: {
          users,
          pagination: {
            current: parseInt(page),
            pages: Math.ceil(total / parseInt(limit)),
            total,
            limit: parseInt(limit),
          },
        },
      });
  });

  // Get user by ID
  static getUserById = catchAsync(async (req, res) => {
    const user = await User.findById(req.params.id)
      .populate('branch', 'name code location')
      .populate('createdBy', 'name email')
      .select('-password');

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Branch admin can only view users in their branch
    if (
      req.user.role === 'branch_admin' &&
      user.branch?._id.toString() !== req.user.branch._id.toString()
    ) {
      throw new AuthorizationError('Access denied. Cannot view users from other branches');
    }

    res.json({
      success: true,
      data: user,
    });
  });

  // Update user
  static updateUser = catchAsync(async (req, res) => {
    console.log('UserController - Update request body:', JSON.stringify(req.body, null, 2));
    
    const user = await User.findById(req.params.id);

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Branch admin restrictions
    if (req.user.role === 'branch_admin') {
      // Can only update users in their branch
      if (user.branch?.toString() !== req.user.branch._id.toString()) {
        throw new AuthorizationError('Access denied. Cannot update users from other branches');
      }

      // Cannot update super admin or other branch admin accounts
      if (user.role === 'super_admin' || user.role === 'branch_admin') {
        throw new AuthorizationError('Access denied. Cannot update admin accounts');
      }

      // Cannot change role or branch
      if (req.body.role || req.body.branch || req.body.branchId) {
        throw new AuthorizationError('Access denied. Cannot change role or branch');
      }
    }

    // Handle branchId field (convert to branch for consistency)
    if (req.body.branchId !== undefined) {
      req.body.branch = req.body.branchId;
      delete req.body.branchId;
    }

    // Validate input
    const allowedFields =
      req.user.role === 'super_admin'
        ? ['name', 'email', 'phone', 'role', 'branch', 'isActive']
        : ['name', 'phone', 'isActive'];

    const updates = {};
    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });
    
    console.log('UserController - Processed updates:', JSON.stringify(updates, null, 2));

    if (Object.keys(updates).length === 0) {
      throw new ValidationError('No valid fields to update');
    }

    // Validate updates
    const { errors, sanitized } = validateUserInput(updates);

    if (errors.length > 0) {
      throw new ValidationError('Validation failed', { errors });
    }

    // Check for email uniqueness if email is being updated
    if (sanitized.email && sanitized.email !== user.email) {
      const existingUser = await User.findOne({
        email: sanitized.email,
        _id: { $ne: user._id },
      });

      if (existingUser) {
        throw new ValidationError('Email already exists');
      }
    }

    // Store old values for audit log
    const oldValues = {};
    Object.keys(sanitized).forEach(key => {
      oldValues[key] = user[key];
    });

    // Update user
    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      sanitized,
      { new: true, runValidators: true },
    )
      .populate('branch', 'name code location')
      .select('-password');

    // Log the update
    await AuditLog.logAction({
      action: 'update',
      entityType: 'User',
      entityId: user._id,
      performedBy: req.user._id,
      details: {
        description: `Updated user: ${updatedUser.name} (${updatedUser.email})`,
        oldValues,
        newValues: sanitized,
        changedFields: Object.keys(sanitized),
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      category: 'user_action',
    });

    res.json({
      success: true,
      message: 'User updated successfully',
      data: updatedUser,
    });
  });

  // Delete/Deactivate user
  static async deleteUser(req, res) {
    try {
      const user = await User.findById(req.params.id);

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }

      // Cannot delete self
      if (user._id.toString() === req.user._id.toString()) {
        return res.status(400).json({
          success: false,
          message: 'Cannot delete your own account',
        });
      }

      // Soft delete by deactivating
      user.isActive = false;
      await user.save();

      res.json({
        success: true,
        message: 'User deactivated successfully',
      });
    } catch (error) {
      console.error('Delete user error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while deleting user',
      });
    }
  }

  // Get users by branch
  static async getUsersByBranch(req, res) {
    try {
      const { branchId } = req.params;

      // Branch admin can only view their own branch
      if (
        req.user.role === 'branch_admin' &&
        branchId !== req.user.branch._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Cannot view users from other branches',
        });
      }

      const users = await User.find({
        branch: branchId,
        isActive: true,
      })
        .populate('branch', 'name code')
        .select('-password')
        .sort({ name: 1 });

      res.json({
        success: true,
        data: users,
      });
    } catch (error) {
      console.error('Get users by branch error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching users',
      });
    }
  }

  // Get assignable users for current user (role-based)
  static getAssignableUsers = catchAsync(async (req, res) => {
    let query = { isActive: true };

    // Role-based filtering
    if (req.user.role === 'super_admin') {
      // Super admins can see all users
      query = { isActive: true };
    } else if (req.user.role === 'branch_admin') {
      // Branch admins can see:
      // 1. All users from their branch (if they have one)
      // 2. All super admins
      if (req.user.branch && req.user.branch._id) {
        query = {
          $or: [
            { 
              branch: req.user.branch._id,
              isActive: true 
            },
            { 
              role: 'super_admin',
              isActive: true 
            }
          ]
        };
      } else {
        // Branch admin without branch - show only super admins
        query = { 
          role: 'super_admin',
          isActive: true 
        };
      }
    } else if (req.user.role === 'sales_user' || req.user.role === 'sales') {
      // Check if sales user has a branch assigned
      if (!req.user.branch || !req.user.branch._id) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Sales user not assigned to any branch.',
        });
      }

      // Sales users can only see users from their own branch
      // (including sales users and branch admin of same branch)
      // Exclude users from 'Unassigned' branch
      const unassignedBranch = await Branch.findOne({
        $or: [
          { name: 'Unassigned' },
          { code: 'UNASSIGNED' }
        ]
      });

      query = {
        branch: req.user.branch._id,
        isActive: true 
      };

      // Exclude unassigned branch if it exists
      if (unassignedBranch) {
        query.branch = { 
          $eq: req.user.branch._id,
          $ne: unassignedBranch._id 
        };
      }
    } else {
      // Unknown role - restrict access
      return res.status(403).json({
        success: false,
        message: 'Access denied. Invalid user role.',
      });
    }

    const users = await User.find(query)
      .populate('branch', 'name code location')
      .select('-password')
      .sort({ name: 1 });

    res.json({
      success: true,
      data: users,
    });
  });

  // Get users by role
  static async getUsersByRole(req, res) {
    try {
      const { role } = req.params;
      const validRoles = ['super_admin', 'branch_admin', 'sales_user'];

      if (!validRoles.includes(role)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid role specified',
        });
      }

      let query = { role, isActive: true };

      // Branch admin can only view users in their branch
      if (req.user.role === 'branch_admin') {
        query.branch = req.user.branch._id;
      }

      const users = await User.find(query)
        .populate('branch', 'name code')
        .select('-password')
        .sort({ name: 1 });

      res.json({
        success: true,
        data: users,
      });
    } catch (error) {
      console.error('Get users by role error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching users',
      });
    }
  }

  // Activate user
  static async activateUser(req, res) {
    try {
      const user = await User.findByIdAndUpdate(
        req.params.id,
        { isActive: true },
        { new: true },
      )
        .populate('branch', 'name code')
        .select('-password');

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }

      res.json({
        success: true,
        message: 'User activated successfully',
        data: user,
      });
    } catch (error) {
      console.error('Activate user error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while activating user',
      });
    }
  }

  // Reset user password
  static async resetPassword(req, res) {
    try {
      const { newPassword } = req.body;

      if (!newPassword) {
        return res.status(400).json({
          success: false,
          message: 'New password is required',
        });
      }

      // Validate new password
      const { errors } = validateUserInput({ password: newPassword });
      if (errors.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Password validation failed',
          errors,
        });
      }

      const user = await User.findById(req.params.id);

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }

      // Update password
      user.password = newPassword;
      await user.save();

      res.json({
        success: true,
        message: 'Password reset successfully',
      });
    } catch (error) {
      console.error('Reset password error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while resetting password',
      });
    }
  }
}

module.exports = UserController;