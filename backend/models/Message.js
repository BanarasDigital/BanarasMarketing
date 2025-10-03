const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    // Message content
    content: {
      type: String,
      required: function() {
        return this.type === 'text' || this.type === 'system';
      },
      trim: true,
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
    },
    
    // Message type
    type: {
      type: String,
      enum: ['text', 'image', 'file', 'voice', 'system', 'lead_update'],
      default: 'text',
      required: true,
    },
    
    // Chat reference
    chat: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chat',
      required: true,
    },
    
    // Sender information
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: function() {
        return this.type !== 'system';
      },
    },
    
    // File/Media information (for non-text messages)
    media: {
      fileName: {
        type: String,
        trim: true,
      },
      fileSize: {
        type: Number,
        min: 0,
      },
      mimeType: {
        type: String,
        trim: true,
      },
      fileUrl: {
        type: String,
        trim: true,
      },
      thumbnailUrl: {
        type: String,
        trim: true,
      },
      duration: {
        type: Number, // For voice messages in seconds
        min: 0,
      },
    },
    
    // Message status
    status: {
      type: String,
      enum: ['sent', 'delivered', 'read', 'failed'],
      default: 'sent',
    },
    
    // Read receipts
    readBy: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        readAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    
    // Reply/Thread functionality
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
    },
    
    // Message reactions (like WhatsApp)
    reactions: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
        },
        emoji: {
          type: String,
          required: true,
        },
        addedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    
    // Lead update specific data (for lead_update type)
    leadUpdate: {
      field: {
        type: String,
        enum: ['status', 'assignedTo', 'priority', 'followUpDate', 'notes'],
      },
      oldValue: {
        type: mongoose.Schema.Types.Mixed,
      },
      newValue: {
        type: mongoose.Schema.Types.Mixed,
      },
      lead: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lead',
      },
    },
    
    // Message flags
    isEdited: {
      type: Boolean,
      default: false,
    },
    
    isDeleted: {
      type: Boolean,
      default: false,
    },
    
    deletedAt: {
      type: Date,
    },
    
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    
    // Delivery tracking
    deliveredAt: {
      type: Date,
    },
    
    // Branch context
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Indexes for better performance
messageSchema.index({ chat: 1, createdAt: -1 });
messageSchema.index({ sender: 1 });
messageSchema.index({ type: 1 });
messageSchema.index({ status: 1 });
messageSchema.index({ 'readBy.user': 1 });
messageSchema.index({ replyTo: 1 });
messageSchema.index({ branch: 1 });
messageSchema.index({ isDeleted: 1 });

// Compound indexes
messageSchema.index({ chat: 1, isDeleted: 1, createdAt: -1 });
messageSchema.index({ sender: 1, createdAt: -1 });

// Virtual for read count
messageSchema.virtual('readCount').get(function() {
  return this.readBy.length;
});

// Virtual for reaction count
messageSchema.virtual('reactionCount').get(function() {
  return this.reactions.length;
});

// Virtual for formatted timestamp
messageSchema.virtual('formattedTime').get(function() {
  return this.createdAt.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
});

// Static method to find messages by chat
messageSchema.statics.findByChatId = function(chatId, limit = 50, skip = 0) {
  return this.find({
    chat: chatId,
    isDeleted: false,
  })
    .populate('sender', 'name email role')
    .populate('replyTo', 'content sender type')
    .populate('readBy.user', 'name')
    .populate('reactions.user', 'name')
    .sort({ createdAt: -1 })
    .limit(limit)
    .skip(skip);
};

// Static method to find unread messages for user
messageSchema.statics.findUnreadForUser = function(userId, chatId = null) {
  const query = {
    'readBy.user': { $ne: userId },
    sender: { $ne: userId },
    isDeleted: false,
  };
  
  if (chatId) {
    query.chat = chatId;
  }
  
  return this.find(query)
    .populate('chat', 'title type lead')
    .populate('sender', 'name')
    .sort({ createdAt: -1 });
};

// Static method to create system message
messageSchema.statics.createSystemMessage = function(chatId, content, branchId) {
  return this.create({
    type: 'system',
    content,
    chat: chatId,
    branch: branchId,
    status: 'delivered',
  });
};

// Static method to create lead update message
messageSchema.statics.createLeadUpdateMessage = function(chatId, leadUpdate, branchId) {
  const content = this.generateLeadUpdateContent(leadUpdate);
  
  return this.create({
    type: 'lead_update',
    content,
    chat: chatId,
    branch: branchId,
    leadUpdate,
    status: 'delivered',
  });
};

// Static method to generate lead update content
messageSchema.statics.generateLeadUpdateContent = function(leadUpdate) {
  const { field, oldValue, newValue } = leadUpdate;
  
  switch (field) {
    case 'status':
      return `Lead status changed from "${oldValue}" to "${newValue}"`;
    case 'assignedTo':
      return `Lead reassigned to ${newValue}`;
    case 'priority':
      return `Lead priority changed from "${oldValue}" to "${newValue}"`;
    case 'followUpDate':
      return `Follow-up date updated to ${new Date(newValue).toLocaleDateString()}`;
    case 'notes':
      return `New note added to lead`;
    default:
      return `Lead updated: ${field}`;
  }
};

// Instance method to mark as read by user
messageSchema.methods.markAsRead = function(userId) {
  const existingRead = this.readBy.find(
    r => r.user.toString() === userId.toString()
  );
  
  if (!existingRead) {
    this.readBy.push({
      user: userId,
      readAt: new Date(),
    });
    
    // Update status if this is the first read
    if (this.status === 'delivered') {
      this.status = 'read';
    }
  }
  
  return this.save();
};

// Instance method to add reaction
messageSchema.methods.addReaction = function(userId, emoji) {
  // Remove existing reaction from this user
  this.reactions = this.reactions.filter(
    r => r.user.toString() !== userId.toString()
  );
  
  // Add new reaction
  this.reactions.push({
    user: userId,
    emoji,
    addedAt: new Date(),
  });
  
  return this.save();
};

// Instance method to remove reaction
messageSchema.methods.removeReaction = function(userId) {
  this.reactions = this.reactions.filter(
    r => r.user.toString() !== userId.toString()
  );
  
  return this.save();
};

// Instance method to soft delete
messageSchema.methods.softDelete = function(deletedBy) {
  this.isDeleted = true;
  this.deletedAt = new Date();
  this.deletedBy = deletedBy;
  
  return this.save();
};

// Pre-save middleware
messageSchema.pre('save', function(next) {
  // Set delivered timestamp
  if (this.isModified('status') && this.status === 'delivered' && !this.deliveredAt) {
    this.deliveredAt = new Date();
  }
  
  next();
});

module.exports = mongoose.model('Message', messageSchema);