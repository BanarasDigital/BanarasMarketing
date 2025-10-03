const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
        'Please enter a valid email',
      ],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false, // Don't include password in queries by default
    },
    role: {
      type: String,
      enum: ['super_admin', 'branch_admin', 'sales_user'],
      required: [true, 'Role is required'],
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: function () {
        return this.role !== 'super_admin';
      },
    },
    phone: {
      type: String,
      trim: true,
      match: [/^[\+]?[1-9][\d]{0,15}$/, 'Please enter a valid phone number'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLogin: {
      type: Date,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    permissions: {
      canViewAllLeads: {
        type: Boolean,
        default: function () {
          return this.role === 'super_admin';
        },
      },
      canAssignLeads: {
        type: Boolean,
        default: function () {
          return this.role === 'super_admin' || this.role === 'branch_admin';
        },
      },
      canImportLeads: {
        type: Boolean,
        default: function () {
          return this.role === 'super_admin';
        },
      },
      canViewReports: {
        type: Boolean,
        default: function () {
          return this.role === 'super_admin' || this.role === 'branch_admin';
        },
      },
      canManageUsers: {
        type: Boolean,
        default: function () {
          return this.role === 'super_admin';
        },
      },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// Indexes for better query performance
userSchema.index({ role: 1 });
userSchema.index({ branch: 1 });
userSchema.index({ isActive: 1 });

// Virtual for full name display
userSchema.virtual('displayName').get(function () {
  return this.name;
});

// Pre-save middleware to hash password
userSchema.pre('save', async function (next) {
  // Only hash the password if it has been modified (or is new)
  if (!this.isModified('password')) return next();

  try {
    // Hash password with cost of 12
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Instance method to check password
userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Instance method to check permissions
userSchema.methods.hasPermission = function (permission) {
  return this.permissions[permission] || false;
};

// Static method to find users by role
userSchema.statics.findByRole = function (role) {
  return this.find({ role, isActive: true });
};

// Static method to find users by branch
userSchema.statics.findByBranch = function (branchId) {
  return this.find({ branch: branchId, isActive: true });
};

module.exports = mongoose.model('User', userSchema);
