const mongoose = require('mongoose');

const branchSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Branch name is required'],
      trim: true,
      unique: true,
      maxlength: [100, 'Branch name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      unique: true,
      sparse: true, // Allows multiple documents with null/undefined values
      uppercase: true,
      trim: true,
      maxlength: [10, 'Branch code cannot exceed 10 characters'],
      match: [
        /^[A-Z0-9]+$/,
        'Branch code can only contain uppercase letters and numbers',
      ],
    },
    location: {
      city: {
        type: String,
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
    contact: {
      phone: {
        type: String,
        trim: true,
        match: [/^[\+]?[1-9][\d]{0,15}$/, 'Please enter a valid phone number'],
      },
      email: {
        type: String,
        lowercase: true,
        trim: true,
        match: [
          /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
          'Please enter a valid email',
        ],
      },
      address: {
        type: String,
        trim: true,
        maxlength: [500, 'Address cannot exceed 500 characters'],
      },
    },
    branchAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    settings: {
      autoAssignLeads: {
        type: Boolean,
        default: false,
      },
      maxLeadsPerSalesUser: {
        type: Number,
        default: 100,
        min: [1, 'Max leads per sales user must be at least 1'],
      },
      leadSources: [
        {
          type: String,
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
        },
      ],
      segments: [
        {
          type: String,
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
        },
      ],
    },
    statistics: {
      totalLeads: {
        type: Number,
        default: 0,
      },
      convertedLeads: {
        type: Number,
        default: 0,
      },
      totalUsers: {
        type: Number,
        default: 0,
      },
      activeUsers: {
        type: Number,
        default: 0,
      },
      lastUpdated: {
        type: Date,
        default: Date.now,
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// Indexes for better query performance
branchSchema.index({ 'location.city': 1 });
branchSchema.index({ 'location.state': 1 });
branchSchema.index({ isActive: 1 });
branchSchema.index({ branchAdmin: 1 });

// Virtual for conversion rate
branchSchema.virtual('conversionRate').get(function () {
  if (this.statistics.totalLeads === 0) return 0;
  return (
    (this.statistics.convertedLeads / this.statistics.totalLeads) *
    100
  ).toFixed(2);
});

// Virtual for full location
branchSchema.virtual('fullLocation').get(function () {
  const { city, state, country } = this.location;
  return `${city}, ${state}, ${country}`;
});

// Pre-save middleware to update statistics
branchSchema.pre('save', function (next) {
  if (this.isModified('statistics')) {
    this.statistics.lastUpdated = new Date();
  }
  next();
});

// Static method to find active branches
branchSchema.statics.findActive = function () {
  return this.find({ isActive: true }).populate('branchAdmin', 'name email');
};

// Static method to find branches by location
branchSchema.statics.findByLocation = function (city, state) {
  const query = { isActive: true };
  if (city) query['location.city'] = new RegExp(city, 'i');
  if (state) query['location.state'] = new RegExp(state, 'i');
  return this.find(query);
};

// Instance method to update statistics
branchSchema.methods.updateStatistics = async function () {
  const Lead = mongoose.model('Lead');
  const User = mongoose.model('User');

  const [totalLeads, convertedLeads, totalUsers, activeUsers] =
    await Promise.all([
      Lead.countDocuments({ branch: this._id }),
      Lead.countDocuments({ branch: this._id, status: 'converted' }),
      User.countDocuments({ branch: this._id }),
      User.countDocuments({ branch: this._id, isActive: true }),
    ]);

  this.statistics = {
    totalLeads,
    convertedLeads,
    totalUsers,
    activeUsers,
    lastUpdated: new Date(),
  };

  return this.save();
};

module.exports = mongoose.model('Branch', branchSchema);
