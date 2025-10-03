const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: [true, 'Action is required'],
      enum: [
        'create',
        'read',
        'update',
        'delete',
        'login',
        'logout',
        'password_change',
        'password_reset',
        'upload',
        'import',
        'export',
        'save_import',
        'assign',
        'manual_assign',
        'bulk_assign',
        'unassign',
        'status_change',
        'branch_transfer',
        'note_added',
        'file_upload',
        'unauthorized_access',
        'failed_login',
        'system_backup',
        'system_restore',
        'verify_duplicates',
        'role_change',
        'branch_change',
      ],
    },
    entityType: {
      type: String,
      required: [true, 'Entity type is required'],
      enum: ['User', 'Lead', 'Branch', 'AuditLog', 'System'],
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: function () {
        return this.entityType !== 'System';
      },
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: function () {
        return this.entityType !== 'System';
      },
    },
    performedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    details: {
      description: {
        type: String,
        required: [true, 'Description is required'],
        trim: true,
        maxlength: [500, 'Description cannot exceed 500 characters'],
      },
      oldValues: {
        type: mongoose.Schema.Types.Mixed,
      },
      newValues: {
        type: mongoose.Schema.Types.Mixed,
      },
      changedFields: [
        {
          type: String,
        },
      ],
      metadata: {
        type: mongoose.Schema.Types.Mixed,
      },
    },
    ipAddress: {
      type: String,
      trim: true,
      match: [
        /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$|^(?:[0-9a-fA-F]{0,4}:){1,7}[0-9a-fA-F]{0,4}$|^::1$|^::$|^::ffff:(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/,
        'Invalid IP address format',
      ],
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: [500, 'User agent cannot exceed 500 characters'],
    },
    sessionId: {
      type: String,
      trim: true,
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
    },
    category: {
      type: String,
      enum: ['security', 'data', 'system', 'user_action', 'business'],
      default: 'user_action',
    },
    tags: [
      {
        type: String,
        trim: true,
        lowercase: true,
      },
    ],
    isSystemGenerated: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: false, // We use performedAt instead
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// Indexes for better query performance
auditLogSchema.index({ performedBy: 1 });
auditLogSchema.index({ entityType: 1 });
auditLogSchema.index({ entityId: 1 });
auditLogSchema.index({ action: 1 });
auditLogSchema.index({ performedAt: -1 });
auditLogSchema.index({ branch: 1 });
auditLogSchema.index({ severity: 1 });
auditLogSchema.index({ category: 1 });

// Compound indexes
auditLogSchema.index({ entityType: 1, entityId: 1 });
auditLogSchema.index({ performedBy: 1, performedAt: -1 });
auditLogSchema.index({ branch: 1, performedAt: -1 });
auditLogSchema.index({ action: 1, entityType: 1 });

// Virtual for formatted date
auditLogSchema.virtual('formattedDate').get(function () {
  return this.performedAt.toLocaleString();
});

// Virtual for time ago
auditLogSchema.virtual('timeAgo').get(function () {
  const now = new Date();
  const diffMs = now - this.performedAt;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays < 30) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;

  return this.performedAt.toLocaleDateString();
});

// Static method to log an action
auditLogSchema.statics.logAction = async function (actionData) {
  try {
    const auditLog = new this(actionData);
    return await auditLog.save();
  } catch (error) {
    console.error('Failed to create audit log:', error);
    // Don't throw error to prevent breaking the main operation
    return null;
  }
};

// Static method to find logs by entity
auditLogSchema.statics.findByEntity = function (
  entityType,
  entityId,
  limit = 50,
) {
  return this.find({ entityType, entityId })
    .populate('performedBy', 'name email role')
    .sort({ performedAt: -1 })
    .limit(limit);
};

// Static method to find logs by user
auditLogSchema.statics.findByUser = function (userId, limit = 100) {
  return this.find({ performedBy: userId })
    .populate('performedBy', 'name email role')
    .sort({ performedAt: -1 })
    .limit(limit);
};

// Static method to find logs by branch
auditLogSchema.statics.findByBranch = function (branchId, limit = 100) {
  return this.find({ branch: branchId })
    .populate('performedBy', 'name email role')
    .populate('branch', 'name code')
    .sort({ performedAt: -1 })
    .limit(limit);
};

// Static method to find security-related logs
auditLogSchema.statics.findSecurityLogs = function (limit = 100) {
  return this.find({
    $or: [
      { category: 'security' },
      {
        action: { $in: ['login', 'logout', 'password_change', 'role_change'] },
      },
      { severity: { $in: ['high', 'critical'] } },
    ],
  })
    .populate('performedBy', 'name email role')
    .sort({ performedAt: -1 })
    .limit(limit);
};

// Static method to get activity summary
auditLogSchema.statics.getActivitySummary = function (
  startDate,
  endDate,
  branchId = null,
) {
  const matchStage = {
    performedAt: {
      $gte: startDate,
      $lte: endDate,
    },
  };

  if (branchId) {
    matchStage.branch = new mongoose.Types.ObjectId(branchId);
  }

  return this.aggregate([
    { $match: matchStage },
    {
      $group: {
        _id: {
          action: '$action',
          entityType: '$entityType',
        },
        count: { $sum: 1 },
        users: { $addToSet: '$performedBy' },
      },
    },
    {
      $group: {
        _id: '$_id.action',
        totalCount: { $sum: '$count' },
        entities: {
          $push: {
            entityType: '$_id.entityType',
            count: '$count',
            uniqueUsers: { $size: '$users' },
          },
        },
      },
    },
    { $sort: { totalCount: -1 } },
  ]);
};

// Pre-save middleware to set branch from user if not provided
auditLogSchema.pre('save', async function (next) {
  if (!this.branch && this.performedBy) {
    try {
      const User = mongoose.model('User');
      const user = await User.findById(this.performedBy).select('branch');
      if (user && user.branch) {
        this.branch = user.branch;
      }
    } catch (error) {
      // Continue without setting branch if user lookup fails
    }
  }
  next();
});

module.exports = mongoose.model('AuditLog', auditLogSchema);
