const mongoose = require('mongoose');

const leadSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      required: [true, 'Date is required'],
      default: Date.now,
    },
    leadSource: {
      type: String,
      required: [true, 'Lead source is required'],
      enum: [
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
      lowercase: true,
    },
    segment: {
      type: String,
      required: [true, 'Segment is required'],
      enum: [
        'bank_nifty_option',
        'stock_future',
        'stock_equity',
        'commodity',
        'forex',
        'crypto',
        'mutual_funds',
        'other',
      ],
      lowercase: true,
    },
    investmentSize: {
      amount: {
        type: Number,
        min: [0, 'Investment amount cannot be negative'],
      },
      currency: {
        type: String,
        default: 'INR',
        enum: ['INR', 'USD', 'EUR', 'GBP'],
      },
      remark: {
        type: String,
        trim: true,
        maxlength: [500, 'Investment remark cannot exceed 500 characters'],
      },
    },
    personalInfo: {
      name: {
        type: String,
        required: [true, 'Name is required'],
        trim: true,
        maxlength: [100, 'Name cannot exceed 100 characters'],
      },
      email: {
        type: String,
        required: false, // Made optional
        lowercase: true,
        trim: true,
        match: [
          /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
          'Please enter a valid email',
        ],
      },
      phone: {
        type: String,
        required: [true, 'Phone is required'],
        trim: true,
        match: [/^[\+]?[1-9][\d]{0,15}$/, 'Please enter a valid phone number'],
      },
      alternatePhone: {
        type: String,
        trim: true,
        match: [
          /^[\+]?[1-9][\d]{0,15}$/,
          'Please enter a valid alternate phone number',
        ],
      },
      city: {
        type: String,
        required: false, // Made optional
        trim: true,
      },
      state: {
        type: String,
        trim: true,
      },
      country: {
        type: String,
        trim: true,
        default: 'India',
      },
      pincode: {
        type: String,
        trim: true,
        match: [/^\d{6}$/, 'Please enter a valid 6-digit pincode'],
      },
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch is required'],
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    status: {
      type: String,
      enum: [
        'unassigned',
        'new',
        'in_progress',
        'interested',
        'not_interested',
        'follow_up',
        'converted',
        'dropped',
      ],
      default: 'new',
      lowercase: true,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
      lowercase: true,
    },
    notes: [
      {
        content: {
          type: String,
          required: [true, 'Note content is required'],
          trim: true,
          maxlength: [1000, 'Note cannot exceed 1000 characters'],
        },
        addedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true,
        },
        addedAt: {
          type: Date,
          default: Date.now,
        },
        type: {
          type: String,
          enum: [
            'general',
            'follow_up',
            'meeting',
            'call',
            'email',
            'important',
          ],
          default: 'general',
        },
      },
    ],
    followUpDate: {
      type: Date,
    },
    lastContactDate: {
      type: Date,
    },
    conversionDate: {
      type: Date,
    },
    conversionValue: {
      type: Number,
      min: [0, 'Conversion value cannot be negative'],
    },
    tags: [
      {
        type: String,
        trim: true,
        lowercase: true,
      },
    ],
    customFields: {
      type: Map,
      of: mongoose.Schema.Types.Mixed,
    },
    importBatch: {
      type: String,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    lastModifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// Indexes for better query performance
leadSchema.index({ 'personalInfo.email': 1 });
leadSchema.index({ 'personalInfo.phone': 1 });
leadSchema.index({ branch: 1 });
leadSchema.index({ assignedTo: 1 });
leadSchema.index({ status: 1 });
leadSchema.index({ leadSource: 1 });
leadSchema.index({ segment: 1 });
leadSchema.index({ date: -1 });
leadSchema.index({ followUpDate: 1 });
leadSchema.index({ priority: 1 });
leadSchema.index({ isActive: 1 });
leadSchema.index({ createdAt: -1 });

// Compound indexes
leadSchema.index({ branch: 1, status: 1 });
leadSchema.index({ assignedTo: 1, status: 1 });
leadSchema.index({ branch: 1, assignedTo: 1 });
leadSchema.index({ leadSource: 1, segment: 1 });

// Virtual for full name
leadSchema.virtual('fullName').get(function () {
  return this.personalInfo.name;
});

// Virtual for full address
leadSchema.virtual('fullAddress').get(function () {
  const { city, state, country, pincode } = this.personalInfo;
  let address = city;
  if (state) address += `, ${state}`;
  if (country) address += `, ${country}`;
  if (pincode) address += ` - ${pincode}`;
  return address;
});

// Virtual for days since creation
leadSchema.virtual('daysSinceCreation').get(function () {
  const now = new Date();
  const created = this.createdAt;
  const diffTime = Math.abs(now - created);
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
});

// Virtual for days until follow up
leadSchema.virtual('daysUntilFollowUp').get(function () {
  if (!this.followUpDate) return null;
  const now = new Date();
  const followUp = this.followUpDate;
  const diffTime = followUp - now;
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
});

// Pre-save middleware
leadSchema.pre('save', function (next) {
  // Set conversion date when status changes to converted
  if (
    this.isModified('status') &&
    this.status === 'converted' &&
    !this.conversionDate
  ) {
    this.conversionDate = new Date();
  }

  // Set last contact date when notes are added
  if (this.isModified('notes') && this.notes.length > 0) {
    this.lastContactDate = new Date();
  }

  next();
});

// Static method to find leads by status
leadSchema.statics.findByStatus = function (status, branchId = null) {
  const query = { status, isActive: true };
  if (branchId) query.branch = branchId;
  return this.find(query)
    .populate('assignedTo', 'name email')
    .populate('branch', 'name code');
};

// Static method to find leads by branch
leadSchema.statics.findByBranch = function (branchId) {
  return this.find({ branch: branchId, isActive: true })
    .populate('assignedTo', 'name email')
    .populate('branch', 'name code')
    .sort({ createdAt: -1 });
};

// Static method to find leads assigned to user
leadSchema.statics.findByAssignedUser = function (userId) {
  return this.find({ assignedTo: userId, isActive: true })
    .populate('branch', 'name code')
    .sort({ createdAt: -1 });
};

// Static method to find leads needing follow up
leadSchema.statics.findFollowUpDue = function (branchId = null) {
  const today = new Date();
  today.setHours(23, 59, 59, 999);

  const query = {
    followUpDate: { $lte: today },
    status: { $in: ['new', 'in_progress', 'interested', 'follow_up'] },
    isActive: true,
  };

  if (branchId) query.branch = branchId;

  return this.find(query)
    .populate('assignedTo', 'name email')
    .populate('branch', 'name code')
    .sort({ followUpDate: 1 });
};

// Instance method to add note
leadSchema.methods.addNote = function (content, addedBy, type = 'general') {
  this.notes.push({
    content,
    addedBy,
    type,
    addedAt: new Date(),
  });
  this.lastContactDate = new Date();
  this.lastModifiedBy = addedBy;
  return this.save();
};

// Instance method to update status
leadSchema.methods.updateStatus = function (newStatus, updatedBy) {
  this.status = newStatus;
  this.lastModifiedBy = updatedBy;

  if (newStatus === 'converted') {
    this.conversionDate = new Date();
  }

  return this.save();
};

// Instance method to assign to user
leadSchema.methods.assignTo = function (userId, assignedBy) {
  this.assignedTo = userId;
  this.lastModifiedBy = assignedBy;
  return this.save();
};

module.exports = mongoose.model('Lead', leadSchema);
