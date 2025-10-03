const jwt = require('jsonwebtoken');
const { User, AuditLog } = require('../models');

// Verify JWT token
const authenticate = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No token provided.',
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id)
      .populate('branch', 'name code location')
      .select('-password');

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid token. User not found.',
      });
    }

    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Account is deactivated.',
      });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Invalid token.',
      });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token expired.',
      });
    }

    console.error('Authentication error:', error);
    res.status(500).json({
      success: false,
      message: 'Authentication failed.',
    });
  }
};

// Role-based authorization
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    if (!roles.includes(req.user.role)) {
      // Log unauthorized access attempt
      AuditLog.logAction({
        action: 'unauthorized_access',
        entityType: 'System',
        performedBy: req.user._id,
        details: {
          description: `Unauthorized access attempt to ${req.method} ${req.originalUrl}`,
          metadata: {
            requiredRoles: roles,
            userRole: req.user.role,
            endpoint: req.originalUrl,
            method: req.method,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'high',
        category: 'security',
      });

      return res.status(403).json({
        success: false,
        message: 'Access denied. Insufficient permissions.',
      });
    }

    next();
  };
};

// Permission-based authorization
const requirePermission = permission => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    if (!req.user.hasPermission(permission)) {
      // Log unauthorized access attempt
      AuditLog.logAction({
        action: 'unauthorized_access',
        entityType: 'System',
        performedBy: req.user._id,
        details: {
          description: `Unauthorized access attempt - missing permission: ${permission}`,
          metadata: {
            requiredPermission: permission,
            userPermissions: req.user.permissions,
            endpoint: req.originalUrl,
            method: req.method,
          },
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'high',
        category: 'security',
      });

      return res.status(403).json({
        success: false,
        message: `Access denied. Missing permission: ${permission}`,
      });
    }

    next();
  };
};

// Branch-based authorization (ensure user can only access their branch data)
const requireBranchAccess = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.',
    });
  }

  // Super admin can access all branches
  if (req.user.role === 'super_admin') {
    return next();
  }

  // Extract branch ID from request (params, query, or body)
  const requestedBranchId =
    req.params.branchId || req.query.branchId || req.body.branchId;

  if (
    requestedBranchId &&
    req.user.branch._id.toString() !== requestedBranchId
  ) {
    // Log unauthorized branch access attempt
    AuditLog.logAction({
      action: 'unauthorized_access',
      entityType: 'System',
      performedBy: req.user._id,
      details: {
        description: `Unauthorized branch access attempt`,
        metadata: {
          userBranch: req.user.branch._id,
          requestedBranch: requestedBranchId,
          endpoint: req.originalUrl,
          method: req.method,
        },
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'high',
      category: 'security',
    });

    return res.status(403).json({
      success: false,
      message: 'Access denied. Cannot access other branch data.',
    });
  }

  next();
};

// Lead ownership authorization (ensure user can only access their assigned leads)
const requireLeadAccess = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    // Super admin and branch admin can access all leads in their scope
    if (req.user.role === 'super_admin' || req.user.role === 'branch_admin') {
      return next();
    }

    // Sales users can only access their assigned leads
    if (req.user.role === 'sales_user') {
      const leadId = req.params.leadId || req.params.id;

      if (leadId) {
        const { Lead } = require('../models');
        const lead = await Lead.findById(leadId);

        if (!lead) {
          return res.status(404).json({
            success: false,
            message: 'Lead not found.',
          });
        }

        if (lead.assignedTo?.toString() !== req.user._id.toString()) {
          // Log unauthorized lead access attempt
          AuditLog.logAction({
            action: 'unauthorized_access',
            entityType: 'Lead',
            entityId: leadId,
            performedBy: req.user._id,
            details: {
              description: `Unauthorized lead access attempt`,
              metadata: {
                leadAssignedTo: lead.assignedTo,
                requestingUser: req.user._id,
                endpoint: req.originalUrl,
                method: req.method,
              },
            },
            ipAddress: req.ip,
            userAgent: req.get('User-Agent'),
            severity: 'medium',
            category: 'security',
          });

          return res.status(403).json({
            success: false,
            message: 'Access denied. You can only access your assigned leads.',
          });
        }
      }
    }

    next();
  } catch (error) {
    console.error('Lead access authorization error:', error);
    res.status(500).json({
      success: false,
      message: 'Authorization failed.',
    });
  }
};

// Audit logging middleware
const auditLog = (action, entityType) => {
  return async (req, res, next) => {
    // Store original res.json to capture response
    const originalJson = res.json;

    res.json = function (data) {
      // Log the action after successful response
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const entityId =
          req.params.id ||
          req.params.leadId ||
          req.params.userId ||
          req.params.branchId;

        // For actions that don't require specific entityId, set entityType to 'System'
        const finalEntityType = entityId ? entityType : 'System';
        const finalEntityId = entityId || undefined;

        AuditLog.logAction({
          action,
          entityType: finalEntityType,
          entityId: finalEntityId,
          performedBy: req.user?._id,
          details: {
            description: `${action} ${entityType}${entityId ? ` (ID: ${entityId})` : ''}`,
            metadata: {
              endpoint: req.originalUrl,
              method: req.method,
              requestBody: req.method !== 'GET' ? req.body : undefined,
              responseStatus: res.statusCode,
            },
          },
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          category: 'user_action',
        });
      }

      return originalJson.call(this, data);
    };

    next();
  };
};

module.exports = {
  authenticate,
  authorize,
  requirePermission,
  requireBranchAccess,
  requireLeadAccess,
  auditLog,
};
