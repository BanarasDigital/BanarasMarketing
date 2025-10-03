const mongoose = require('mongoose');

const chatSchema = new mongoose.Schema(
  {
    // Chat participants
    participants: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true,
        },
        role: {
          type: String,
          enum: ['admin', 'member'],
          default: 'member',
        },
        joinedAt: {
          type: Date,
          default: Date.now,
        },
        lastSeen: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    
    // Chat type and context
    type: {
      type: String,
      enum: ['lead_chat', 'group_chat', 'direct_message', 'branch_group', 'admin_group'],
      required: true,
    },
    
    // Group type for group chats
    groupType: {
      type: String,
      enum: ['branch_default', 'custom', 'admin_only'],
      required: function() {
        return this.type === 'group_chat' || this.type === 'branch_group' || this.type === 'admin_group';
      },
    },
    
    // Associated lead (for lead_chat type)
    lead: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      required: function() {
        return this.type === 'lead_chat';
      },
    },
    
    // Chat metadata
    title: {
      type: String,
      trim: true,
      maxlength: [100, 'Chat title cannot exceed 100 characters'],
    },
    
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Chat description cannot exceed 500 characters'],
    },
    
    // Last message info for quick display
    lastMessage: {
      content: {
        type: String,
        trim: true,
      },
      sender: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      timestamp: {
        type: Date,
      },
      messageType: {
        type: String,
        enum: ['text', 'image', 'file', 'voice', 'system'],
        default: 'text',
      },
    },
    
    // Chat settings
    settings: {
      isArchived: {
        type: Boolean,
        default: false,
      },
      isMuted: {
        type: Boolean,
        default: false,
      },
      allowFileSharing: {
        type: Boolean,
        default: true,
      },
      allowVoiceMessages: {
        type: Boolean,
        default: true,
      },
    },
    
    // Access control settings
    accessControl: {
      // Who can add new members
      canAddMembers: [{
        type: String,
        enum: ['admin', 'branch_admin', 'super_admin', 'all_members'],
      }],
      // Who can remove members
      canRemoveMembers: [{
        type: String,
        enum: ['admin', 'branch_admin', 'super_admin'],
      }],
      // Branch restriction
      branchRestricted: {
        type: Boolean,
        default: true,
      },
      // Allowed roles
      allowedRoles: [{
        type: String,
        enum: ['super_admin', 'branch_admin', 'sales_user'],
      }],
    },
    
    // Associated branch
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: function() {
        return this.type !== 'admin_group';
      },
    },
    
    // Chat status
    isActive: {
      type: Boolean,
      default: true,
    },
    
    // Created by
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
  }
);

// Indexes for better performance
chatSchema.index({ 'participants.user': 1 });
chatSchema.index({ lead: 1 });
chatSchema.index({ branch: 1 });
chatSchema.index({ type: 1 });
chatSchema.index({ 'lastMessage.timestamp': -1 });
chatSchema.index({ isActive: 1 });
chatSchema.index({ createdAt: -1 });

// Compound indexes
chatSchema.index({ branch: 1, type: 1 });
chatSchema.index({ 'participants.user': 1, isActive: 1 });

// Virtual for participant count
chatSchema.virtual('participantCount').get(function() {
  return this.participants.length;
});

// Virtual for unread count (will be calculated per user)
chatSchema.virtual('unreadCount').get(function() {
  // This will be populated dynamically based on user's last seen
  return 0;
});

// Static method to find chats by user
chatSchema.statics.findByUser = function(userId, branchId = null) {
  const query = {
    'participants.user': userId,
    isActive: true,
  };
  
  if (branchId) {
    query.branch = branchId;
  }
  
  return this.find(query)
    .populate('participants.user', 'name email role')
    .populate('lead', 'personalInfo.name status')
    .populate('branch', 'name code')
    .populate('lastMessage.sender', 'name')
    .sort({ 'lastMessage.timestamp': -1 });
};

// Static method to find lead chat
chatSchema.statics.findLeadChat = function(leadId) {
  return this.findOne({
    lead: leadId,
    type: 'lead_chat',
    isActive: true,
  })
    .populate('participants.user', 'name email role')
    .populate('lead', 'personalInfo.name status assignedTo')
    .populate('branch', 'name code');
};

// Static method to create lead chat
chatSchema.statics.createLeadChat = function(leadId, createdBy, participants = []) {
  const chatData = {
    type: 'lead_chat',
    lead: leadId,
    participants: participants.map(userId => ({
      user: userId,
      role: userId.toString() === createdBy.toString() ? 'admin' : 'member',
    })),
    createdBy,
  };
  
  return this.create(chatData);
};

// Static method to find branch default group
chatSchema.statics.findBranchDefaultGroup = function(branchId) {
  return this.findOne({
    branch: branchId,
    type: 'branch_group',
    groupType: 'branch_default',
    isActive: true,
  })
    .populate('participants.user', 'name email role')
    .populate('branch', 'name code');
};

// Static method to create branch default group
chatSchema.statics.createBranchDefaultGroup = function(branchId, createdBy, branchName) {
  const chatData = {
    type: 'branch_group',
    groupType: 'branch_default',
    title: `${branchName} - Team Group`,
    description: `Default group for all ${branchName} branch members`,
    branch: branchId,
    participants: [{
      user: createdBy,
      role: 'admin',
    }],
    createdBy,
    accessControl: {
      canAddMembers: 'branch_admin',
      canRemoveMembers: 'branch_admin',
      branchRestricted: true,
      allowedRoles: ['branch_admin', 'sales_user'],
    },
  };
  
  return this.create(chatData);
};

// Static method to find user's branch groups
chatSchema.statics.findBranchGroups = function(userId, branchId) {
  return this.find({
    'participants.user': userId,
    branch: branchId,
    type: { $in: ['branch_group', 'admin_group'] },
    isActive: true,
  })
    .populate('participants.user', 'name email role')
    .populate('branch', 'name code')
    .sort({ 'lastMessage.timestamp': -1 });
};

// Static method to check if user can access chat
chatSchema.statics.canUserAccess = function(chatId, userId, userRole, userBranch) {
  return this.findById(chatId).then(chat => {
    if (!chat) return false;
    
    // Super admin can access everything
    if (userRole === 'super_admin') return true;
    
    // Check if user is participant
    const isParticipant = chat.participants.some(p => 
      p.user.toString() === userId.toString()
    );
    
    if (!isParticipant) {
      // Branch admin can access their branch chats
      if (userRole === 'branch_admin' && chat.branch.toString() === userBranch.toString()) {
        return true;
      }
      return false;
    }
    
    // Check branch restriction
    if (chat.accessControl.branchRestricted && 
        chat.branch.toString() !== userBranch.toString()) {
      return false;
    }
    
    // Check role restriction
    if (chat.accessControl.allowedRoles.length > 0 && 
        !chat.accessControl.allowedRoles.includes(userRole)) {
      return false;
    }
    
    return true;
  });
};

// Instance method to add participant
chatSchema.methods.addParticipant = function(userId, role = 'member') {
  const existingParticipant = this.participants.find(
    p => p.user.toString() === userId.toString()
  );
  
  if (!existingParticipant) {
    this.participants.push({
      user: userId,
      role,
      joinedAt: new Date(),
    });
  }
  
  return this.save();
};

// Instance method to remove participant
chatSchema.methods.removeParticipant = function(userId) {
  this.participants = this.participants.filter(
    p => p.user.toString() !== userId.toString()
  );
  
  return this.save();
};

// Instance method to update last seen
chatSchema.methods.updateLastSeen = function(userId) {
  const participant = this.participants.find(
    p => p.user.toString() === userId.toString()
  );
  
  if (participant) {
    participant.lastSeen = new Date();
    return this.save();
  }
  
  return Promise.resolve(this);
};

// Instance method to update last message
chatSchema.methods.updateLastMessage = function(messageData) {
  this.lastMessage = {
    content: messageData.content,
    sender: messageData.sender,
    timestamp: messageData.timestamp || new Date(),
    messageType: messageData.type || 'text',
  };
  
  return this.save();
};

module.exports = mongoose.model('Chat', chatSchema);