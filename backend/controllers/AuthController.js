const { User, AuditLog } = require('../models');
const { generateTokenPair, verifyToken } = require('../utils/jwt');
const { validateUserInput } = require('../utils/validation');

class AuthController {
  // Register a new user (Super Admin and Branch Admin)
  static async register(req, res) {
    try {
      // Only super admin and branch admin can create new users
      if (req.user.role !== 'super_admin' && req.user.role !== 'branch_admin') {
        return res.status(403).json({
          success: false,
          message: 'Only Super Admin and Branch Admin can create new users',
        });
      }

      const { errors, sanitized } = validateUserInput(req.body);

      if (errors.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
      }

      // Check if user already exists
      const existingUser = await User.findOne({ email: sanitized.email });
      if (existingUser) {
        return res.status(400).json({
          success: false,
          message: 'User with this email already exists',
        });
      }

      // Branch admin restrictions
      if (req.user.role === 'branch_admin') {
        // Branch admin can only create sales_user role
        if (sanitized.role !== 'sales_user') {
          return res.status(403).json({
            success: false,
            message: 'Branch Admin can only create Sales User accounts',
          });
        }

        // Force branch to be the branch admin's branch (no validation needed)
        req.body.branch = req.user.branch._id;
      } else {
        // Validate branch requirement for non-super-admin roles (only for super admin creating users)
        if (sanitized.role !== 'super_admin' && !req.body.branch) {
          return res.status(400).json({
            success: false,
            message: 'Branch is required for Branch Admin and Sales User roles',
          });
        }
      }

      // Create new user
      const userData = {
        ...sanitized,
        createdBy: req.user._id,
      };

      if (req.body.branch) {
        userData.branch = req.body.branch;
      }

      const user = new User(userData);
      await user.save();

      // Remove password from response
      const userResponse = user.toObject();
      delete userResponse.password;

      // Log user creation
      await AuditLog.logAction({
        action: 'create',
        entityType: 'User',
        entityId: user._id,
        performedBy: req.user._id,
        details: {
          description: `Created new user: ${user.name} (${user.email})`,
          metadata: {
            userRole: user.role,
            userBranch: user.branch,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'user_action',
      });

      res.status(201).json({
        success: true,
        message: 'User created successfully',
        data: userResponse,
      });
    } catch (error) {
      console.error('Registration error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during registration',
      });
    }
  }

  // Refresh access token using refresh token
  static async refreshToken(req, res) {
    try {
      const { refreshToken } = req.body;

      if (!refreshToken) {
        return res.status(400).json({
          success: false,
          message: 'Refresh token is required',
        });
      }

      let decoded;
      try {
        decoded = verifyToken(refreshToken);
      } catch (err) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or expired refresh token',
        });
      }

      const user = await User.findById(decoded.id)
        .populate('branch', 'name code location')
        .select('-password');

      if (!user || !user.isActive) {
        return res.status(401).json({
          success: false,
          message: 'User not authorized',
        });
      }

      const tokenPayload = {
        id: user._id,
        email: user.email,
        role: user.role,
        branch: user.branch?._id,
      };

      // Issue a new access token (and optionally a new refresh token)
      const tokens = generateTokenPair(tokenPayload);

      return res.json({
        success: true,
        message: 'Token refreshed successfully',
        data: {
          accessToken: tokens.accessToken,
        },
      });
    } catch (error) {
      console.error('Refresh token error:', error);
      return res.status(500).json({
        success: false,
        message: 'Server error during token refresh',
      });
    }
  }

  // Login user
  static async login(req, res) {
    try {
      const { email, password } = req.body;
      console.log('Login attempt for email:', email);

      // Validate input
      if (!email || !password) {
        return res.status(400).json({
          success: false,
          message: 'Email and password are required',
        });
      }

      // Find user and include password for comparison
      const user = await User.findOne({ email: email.toLowerCase() })
        .select('+password')
        .populate('branch', 'name code location');

      console.log('User found:', user ? user.email : 'Not found');

      if (!user) {
        // Log failed login attempt
        await AuditLog.logAction({
          action: 'login',
          entityType: 'System',
          performedBy: null,
          details: {
            description: `Failed login attempt - user not found: ${email}`,
            metadata: {
              email,
              reason: 'user_not_found',
            },
          },
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          severity: 'medium',
          category: 'security',
        });

        return res.status(401).json({
          success: false,
          message: 'Invalid credentials',
        });
      }

      // Check if user is active
      if (!user.isActive) {
        // Log failed login attempt
        await AuditLog.logAction({
          action: 'login',
          entityType: 'User',
          entityId: user._id,
          performedBy: user._id,
          details: {
            description: `Failed login attempt - account deactivated: ${email}`,
            metadata: {
              email,
              reason: 'account_deactivated',
            },
          },
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          severity: 'medium',
          category: 'security',
        });

        return res.status(401).json({
          success: false,
          message: 'Account is deactivated',
        });
      }

      // Check password
      console.log('Checking password for user:', user.email);
      const isPasswordValid = await user.comparePassword(password);
      console.log('Password valid:', isPasswordValid);
      if (!isPasswordValid) {
        // Log failed login attempt
        await AuditLog.logAction({
          action: 'login',
          entityType: 'User',
          entityId: user._id,
          performedBy: user._id,
          details: {
            description: `Failed login attempt - invalid password: ${email}`,
            metadata: {
              email,
              reason: 'invalid_password',
            },
          },
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          severity: 'high',
          category: 'security',
        });

        return res.status(401).json({
          success: false,
          message: 'Invalid credentials',
        });
      }

      // Update last login
      user.lastLogin = new Date();
      await user.save();

      // Generate tokens
      const tokenPayload = {
        id: user._id,
        email: user.email,
        role: user.role,
        branch: user.branch?._id,
      };

      const tokens = generateTokenPair(tokenPayload);

      // Remove password from response
      const userResponse = user.toObject();
      delete userResponse.password;

      // Log successful login
      await AuditLog.logAction({
        action: 'login',
        entityType: 'User',
        entityId: user._id,
        performedBy: user._id,
        details: {
          description: `Successful login: ${user.name} (${user.email})`,
          metadata: {
            email: user.email,
            role: user.role,
            branch: user.branch?.name,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'user_action',
      });

      res.json({
        success: true,
        message: 'Login successful',
        data: {
          user: userResponse,
          tokens,
        },
      });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during login',
      });
    }
  }

  // Logout user
  static async logout(req, res) {
    try {
      // Log logout
      await AuditLog.logAction({
        action: 'logout',
        entityType: 'User',
        entityId: req.user._id,
        performedBy: req.user._id,
        details: {
          description: `User logged out: ${req.user.name} (${req.user.email})`,
          metadata: {
            email: req.user.email,
            role: req.user.role,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'user_action',
      });

      res.json({
        success: true,
        message: 'Logout successful',
      });
    } catch (error) {
      console.error('Logout error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during logout',
      });
    }
  }

  // Get current user profile
  static async getProfile(req, res) {
    try {
      const user = await User.findById(req.user._id)
        .populate('branch', 'name code location')
        .select('-password');

      res.json({
        success: true,
        data: user,
      });
    } catch (error) {
      console.error('Get profile error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching profile',
      });
    }
  }

  // Update user profile
  static async updateProfile(req, res) {
    try {
      const allowedFields = ['name', 'phone'];
      const updates = {};

      // Only allow updating specific fields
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
      const { errors, sanitized } = validateUserInput(updates);

      if (errors.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
        });
      }

      const user = await User.findByIdAndUpdate(req.user._id, sanitized, {
        new: true,
        runValidators: true,
      })
        .populate('branch', 'name code location')
        .select('-password');

      res.json({
        success: true,
        message: 'Profile updated successfully',
        data: user,
      });
    } catch (error) {
      console.error('Profile update error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while updating profile',
      });
    }
  }

  // Change user password
  static async changePassword(req, res) {
    try {
      const { currentPassword, newPassword } = req.body;

      if (!currentPassword || !newPassword) {
        return res.status(400).json({
          success: false,
          message: 'Current password and new password are required',
        });
      }

      // Get user with password
      const user = await User.findById(req.user._id).select('+password');

      // Verify current password
      const isCurrentPasswordValid =
        await user.comparePassword(currentPassword);
      if (!isCurrentPasswordValid) {
        return res.status(400).json({
          success: false,
          message: 'Current password is incorrect',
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

      // Update password
      user.password = newPassword;
      await user.save();

      res.json({
        success: true,
        message: 'Password changed successfully',
      });
    } catch (error) {
      console.error('Password change error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while changing password',
      });
    }
  }

  // Initialize first super admin user (only if no users exist)
  static async initializeFirstAdmin(req, res) {
    try {
      // Check if any users already exist
      const userCount = await User.countDocuments();
      if (userCount > 0) {
        return res.status(400).json({
          success: false,
          message: 'System already initialized. Users exist in the database.',
        });
      }

      const { name, email, password } = req.body;

      // Validate required fields
      if (!name || !email || !password) {
        return res.status(400).json({
          success: false,
          message: 'Name, email, and password are required',
        });
      }

      // Create the first super admin user
      const userData = {
        name: name.trim(),
        email: email.toLowerCase().trim(),
        password,
        role: 'super_admin',
        isActive: true,
      };

      const user = new User(userData);
      await user.save();

      // Generate tokens for the new admin user
      const tokenPayload = {
        id: user._id,
        email: user.email,
        role: user.role,
        branch: user.branch?._id,
      };

      const tokens = generateTokenPair(tokenPayload);

      // Remove password from response
      const userResponse = user.toObject();
      delete userResponse.password;

      // Log system initialization
      await AuditLog.logAction({
        action: 'initialize',
        entityType: 'System',
        entityId: user._id,
        performedBy: user._id,
        details: {
          description: `System initialized with first super admin: ${user.name} (${user.email})`,
          metadata: {
            userRole: user.role,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        category: 'system',
      });

      res.status(201).json({
        success: true,
        message: 'System initialized successfully with first super admin user',
        data: {
          user: userResponse,
          tokens,
        },
      });
    } catch (error) {
      console.error('System initialization error:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during system initialization',
      });
    }
  }
}

module.exports = AuthController;
