const Chat = require('../models/Chat');
const Message = require('../models/Message');
const Lead = require('../models/Lead');
const User = require('../models/User');
const { validationResult } = require('express-validator');
const { 
  generateFileUrl, 
  getChatFileInfo, 
  getFileType,
  cleanupChatFile 
} = require('../utils/chatFileUpload');

class ChatController {
  // Get all chats for current user
  static async getUserChats(req, res) {
    try {
      const userId = req.user.id;
      const userRole = req.user.role;
      const userBranch = req.user.branch;
      const { page = 1, limit = 20, type = 'all' } = req.query;
      
      let query = {
        'participants.user': userId,
        isActive: true,
      };
      
      // Filter by chat type if specified
      if (type === 'groups') {
        query.type = { $in: ['branch_group', 'admin_group', 'group_chat'] };
      } else if (type === 'direct') {
        query.type = { $in: ['direct_message', 'lead_chat'] };
      } else if (type === 'branch') {
        query.type = { $in: ['branch_group', 'admin_group'] };
        query.branch = userBranch;
      }
      
      // Super admin can see all chats, others see only their branch chats
      if (userRole !== 'super_admin') {
        query.branch = userBranch;
      }
      
      const chats = await Chat.find(query)
        .populate('participants.user', 'name email role')
        .populate('branch', 'name code')
        .populate('lead', 'personalInfo.name status')
        .sort({ 'lastMessage.timestamp': -1 })
        .limit(limit * 1)
        .skip((page - 1) * limit);
      
      // Calculate unread count for each chat
      const chatsWithUnread = await Promise.all(
        chats.map(async (chat) => {
          const unreadCount = await Message.countDocuments({
            chat: chat._id,
            'readBy.user': { $ne: userId },
            sender: { $ne: userId },
            isDeleted: false,
          });
          
          return {
            ...chat.toObject(),
            unreadCount,
          };
        })
      );
      
      // Get total count for pagination
      const totalCount = await Chat.countDocuments(query);
      
      res.json({
        success: true,
        data: chatsWithUnread,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: totalCount,
          pages: Math.ceil(totalCount / limit),
        },
      });
    } catch (error) {
      console.error('Get user chats error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch chats',
        error: error.message,
      });
    }
  }
  
  // Get or create lead chat
  static async getOrCreateLeadChat(req, res) {
    try {
      const { leadId } = req.params;
      const userId = req.user.id;
      
      // Verify lead exists and user has access
      const lead = await Lead.findById(leadId).populate('assignedTo branch');
      if (!lead) {
        return res.status(404).json({
          success: false,
          message: 'Lead not found',
        });
      }
      
      // Check if user has access to this lead
      const hasAccess = 
        req.user.role === 'super_admin' ||
        (req.user.role === 'branch_admin' && lead.branch._id.toString() === req.user.branch.toString()) ||
        (lead.assignedTo && lead.assignedTo._id.toString() === userId);
      
      if (!hasAccess) {
        return res.status(403).json({
          success: false,
          message: 'Access denied to this lead',
        });
      }
      
      // Check if chat already exists
      let chat = await Chat.findLeadChat(leadId);
      
      if (!chat) {
        // Create new chat with relevant participants
        const participants = [userId];
        
        // Add assigned user if different
        if (lead.assignedTo && lead.assignedTo._id.toString() !== userId) {
          participants.push(lead.assignedTo._id);
        }
        
        // Add branch admin if user is sales_user
        if (req.user.role === 'sales_user') {
          const branchAdmin = await User.findOne({
            branch: lead.branch._id,
            role: 'branch_admin',
            isActive: true,
          });
          
          if (branchAdmin && !participants.includes(branchAdmin._id.toString())) {
            participants.push(branchAdmin._id);
          }
        }
        
        chat = await Chat.create({
          type: 'lead_chat',
          lead: leadId,
          title: `Lead: ${lead.personalInfo.name}`,
          participants: participants.map(id => ({
            user: id,
            role: id === userId ? 'admin' : 'member',
          })),
          branch: lead.branch._id,
          createdBy: userId,
        });
        
        // Create system message
        await Message.createSystemMessage(
          chat._id,
          `Chat created for lead: ${lead.personalInfo.name}`,
          lead.branch._id
        );
        
        // Populate the chat
        chat = await Chat.findById(chat._id)
          .populate('participants.user', 'name email role')
          .populate('lead', 'personalInfo.name status assignedTo')
          .populate('branch', 'name code');
      }
      
      res.json({
        success: true,
        data: chat,
      });
    } catch (error) {
      console.error('Get/Create lead chat error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get or create lead chat',
        error: error.message,
      });
    }
  }
  
  // Get chat messages
  static async getChatMessages(req, res) {
    try {
      const { chatId } = req.params;
      const { page = 1, limit = 50 } = req.query;
      const userId = req.user.id;
      
      // Verify user is participant of this chat
      const chat = await Chat.findById(chatId);
      if (!chat) {
        return res.status(404).json({
          success: false,
          message: 'Chat not found',
        });
      }
      
      const isParticipant = chat.participants.some(
        p => p.user.toString() === userId
      );
      
      if (!isParticipant) {
        return res.status(403).json({
          success: false,
          message: 'Access denied to this chat',
        });
      }
      
      const messages = await Message.findByChatId(
        chatId,
        parseInt(limit),
        (page - 1) * limit
      );
      
      // Mark messages as read
      await Message.updateMany(
        {
          chat: chatId,
          'readBy.user': { $ne: userId },
          sender: { $ne: userId },
          isDeleted: false,
        },
        {
          $push: {
            readBy: {
              user: userId,
              readAt: new Date(),
            },
          },
        }
      );
      
      // Update user's last seen in chat
      await chat.updateLastSeen(userId);
      
      res.json({
        success: true,
        data: messages.reverse(), // Reverse to show oldest first
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          hasMore: messages.length === parseInt(limit),
        },
      });
    } catch (error) {
      console.error('Get chat messages error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch messages',
        error: error.message,
      });
    }
  }
  
  // Send message
  static async sendMessage(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array(),
        });
      }
      
      const { chatId } = req.params;
      const { content, type = 'text', replyTo } = req.body;
      const userId = req.user.id;
      
      // Verify chat exists and user is participant
      const chat = await Chat.findById(chatId);
      if (!chat) {
        return res.status(404).json({
          success: false,
          message: 'Chat not found',
        });
      }
      
      const isParticipant = chat.participants.some(
        p => p.user.toString() === userId
      );
      
      if (!isParticipant) {
        return res.status(403).json({
          success: false,
          message: 'Access denied to this chat',
        });
      }
      
      // For admin groups without a branch, use the Unassigned branch
      const messageBranch = chat.branch || '68da271321fcb1ed4d8e28fe';

      // Create message
      const messageData = {
        content,
        type,
        chat: chatId,
        sender: userId,
        branch: messageBranch,
        status: 'delivered',
      };
      
      if (replyTo) {
        messageData.replyTo = replyTo;
      }
      
      const message = await Message.create(messageData);
      
      // Update chat's last message
      await chat.updateLastMessage({
        content,
        sender: userId,
        type,
        timestamp: message.createdAt,
      });
      
      // Populate message for response
      const populatedMessage = await Message.findById(message._id)
        .populate('sender', 'name email role')
        .populate('replyTo', 'content sender type');
      
      // Emit real-time event to other participants
      if (global.io) {
        global.io.to(`chat_${chatId}`).emit('new_message', populatedMessage);
        console.log(`File message emitted to chat_${chatId}`);
      }
      
      res.status(201).json({
        success: true,
        data: populatedMessage,
      });
    } catch (error) {
      console.error('Send message error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to send message',
        error: error.message,
      });
    }
  }
  
  // Add reaction to message
  static async addReaction(req, res) {
    try {
      const { messageId } = req.params;
      const { emoji } = req.body;
      const userId = req.user.id;
      
      if (!emoji) {
        return res.status(400).json({
          success: false,
          message: 'Emoji is required',
        });
      }
      
      const message = await Message.findById(messageId);
      if (!message) {
        return res.status(404).json({
          success: false,
          message: 'Message not found',
        });
      }
      
      // Verify user has access to this chat
      const chat = await Chat.findById(message.chat);
      const isParticipant = chat.participants.some(
        p => p.user.toString() === userId
      );
      
      if (!isParticipant) {
        return res.status(403).json({
          success: false,
          message: 'Access denied',
        });
      }
      
      await message.addReaction(userId, emoji);
      
      res.json({
        success: true,
        message: 'Reaction added successfully',
      });
    } catch (error) {
      console.error('Add reaction error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to add reaction',
        error: error.message,
      });
    }
  }
  
  // Create group chat
  static async createGroupChat(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array(),
        });
      }
      
      const { title, description, participants } = req.body;
      const userId = req.user.id;
      
      // Verify all participants exist and are in same branch
      const users = await User.find({
        _id: { $in: participants },
        branch: req.user.branch,
        isActive: true,
      });
      
      if (users.length !== participants.length) {
        return res.status(400).json({
          success: false,
          message: 'Some participants are invalid or not in your branch',
        });
      }
      
      // Create group chat
      const chat = await Chat.create({
        type: 'group_chat',
        title,
        description,
        participants: [
          { user: userId, role: 'admin' },
          ...participants
            .filter(id => id !== userId)
            .map(id => ({ user: id, role: 'member' })),
        ],
        branch: req.user.branch,
        createdBy: userId,
      });
      
      // Create system message
      await Message.createSystemMessage(
        chat._id,
        `Group "${title}" created by ${req.user.name}`,
        req.user.branch
      );
      
      // Populate and return
      const populatedChat = await Chat.findById(chat._id)
        .populate('participants.user', 'name email role')
        .populate('branch', 'name code');
      
      res.status(201).json({
        success: true,
        data: populatedChat,
      });
    } catch (error) {
      console.error('Create group chat error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to create group chat',
        error: error.message,
      });
    }
  }
  
  // Get unread message count
  static async getUnreadCount(req, res) {
    try {
      const userId = req.user.id;
      
      const unreadCount = await Message.countDocuments({
        'readBy.user': { $ne: userId },
        sender: { $ne: userId },
        isDeleted: false,
      });
      
      res.json({
        success: true,
        data: { unreadCount },
      });
    } catch (error) {
      console.error('Get unread count error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get unread count',
        error: error.message,
      });
    }
  }

  // Create branch group (only branch admin can create)
  static async createBranchGroup(req, res) {
    try {
      const { title, description, participantIds = [], branchId } = req.body;
      const userId = req.user.id;
      const userRole = req.user.role;
      const userBranch = req.user.branch;

      // Check if user can create branch groups
      if (!['branch_admin', 'super_admin'].includes(userRole)) {
        return res.status(403).json({
          success: false,
          message: 'Only branch admins can create branch groups',
        });
      }

      // Determine the target branch and validate participants
      let targetBranch;
      let allowCrossBranch = false;
      
      if (userRole === 'super_admin') {
        // Super Admin can create cross-branch groups
        allowCrossBranch = true;
        
        // Get all participant users to analyze their branches
        const participantUsers = await User.find({ 
          _id: { $in: participantIds },
          isActive: true 
        }).populate('branch');
        
        if (participantUsers.length !== participantIds.length) {
          return res.status(400).json({
            success: false,
            message: 'Some selected users are not found or inactive',
          });
        }
        
        // Get all unique branches from participants
        const participantBranches = [...new Set(participantUsers.map(user => user.branch._id.toString()))];
        
        if (participantBranches.length === 1) {
          // All users from same branch
          targetBranch = participantBranches[0];
        } else {
          // Cross-branch group - use the first branch or specified branch
          targetBranch = branchId || participantBranches[0];
        }
      } else {
        // Branch admin uses their own branch and can only add users from their branch
        targetBranch = userBranch;
        allowCrossBranch = false;
        
        // For branch admin, restrict to their branch users only
        const branchUsers = await User.find({ 
          branch: targetBranch, 
          isActive: true,
          _id: { $in: participantIds }
        });
        
        if (branchUsers.length !== participantIds.length) {
          return res.status(400).json({
            success: false,
            message: 'You can only add users from your branch',
          });
        }
      }

      // Create the group
      const chat = new Chat({
        type: 'branch_group',
        groupType: 'custom',
        title,
        description,
        branch: targetBranch,
        createdBy: userId,
        participants: [
          { user: userId, role: 'admin', joinedAt: new Date() },
          ...participantIds.map(id => ({ 
            user: id, 
            role: 'member', 
            joinedAt: new Date() 
          }))
        ],
        accessControl: {
          canAddMembers: ['admin'],
          canRemoveMembers: ['admin'],
          branchRestricted: !allowCrossBranch, // Allow cross-branch if Super Admin created it
          allowedRoles: allowCrossBranch 
            ? ['super_admin', 'branch_admin', 'sales_user'] 
            : ['branch_admin', 'sales_user']
        }
      });

      await chat.save();

      // Create system message
      await Message.createSystemMessage(
        chat._id,
        `Group "${title}" created`,
        targetBranch
      );

      const populatedChat = await Chat.findById(chat._id)
        .populate('participants.user', 'name email role');

      res.status(201).json({
        success: true,
        data: populatedChat,
      });
    } catch (error) {
      console.error('Create branch group error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to create branch group',
        error: error.message,
      });
    }
  }

  // Create admin group (only super admin can create)
  static async createAdminGroup(req, res) {
    try {
      const { title, description, participantIds = [] } = req.body;
      const userId = req.user.id;
      const userRole = req.user.role;

      // Only super admin can create admin groups
      if (userRole !== 'super_admin') {
        return res.status(403).json({
          success: false,
          message: 'Only super admin can create admin groups',
        });
      }

      // Create the group
      const chat = new Chat({
        type: 'admin_group',
        groupType: 'admin_only',
        title,
        description,
        createdBy: userId,
        participants: [
          { user: userId, role: 'admin', joinedAt: new Date() },
          ...participantIds.map(id => ({ 
            user: id, 
            role: 'member', 
            joinedAt: new Date() 
          }))
        ],
        accessControl: {
          canAddMembers: ['admin'],
          canRemoveMembers: ['admin'],
          branchRestricted: false,
          allowedRoles: ['super_admin', 'branch_admin', 'sales_user']
        }
      });

      await chat.save();

      // Create system message for group creation
      await Message.createSystemMessage(
        chat._id,
        `Admin group "${title}" has been created`,
        userId,
        req.user.branch // Use creator's branch for system message
      );

      const populatedChat = await Chat.findById(chat._id)
        .populate('participants.user', 'name email role')
        .populate('branch', 'name code');

      res.status(201).json({
        success: true,
        data: populatedChat,
      });
    } catch (error) {
      console.error('Create admin group error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to create admin group',
        error: error.message,
      });
    }
  }

  // Add member to group
  static async addGroupMember(req, res) {
    try {
      const { chatId } = req.params;
      const { userId: newUserId } = req.body;
      const currentUserId = req.user.id;
      const currentUserRole = req.user.role;
      const currentUserBranch = req.user.branch;

      const chat = await Chat.findById(chatId);
      if (!chat) {
        return res.status(404).json({
          success: false,
          message: 'Chat not found',
        });
      }

      // Check if current user can add members
      const currentParticipant = chat.participants.find(
        p => p.user.toString() === currentUserId
      );

      if (!currentParticipant || !chat.accessControl.canAddMembers.includes(currentParticipant.role)) {
        return res.status(403).json({
          success: false,
          message: 'You do not have permission to add members',
        });
      }

      // Check if user is already a participant
      const existingParticipant = chat.participants.find(
        p => p.user.toString() === newUserId
      );

      if (existingParticipant) {
        return res.status(400).json({
          success: false,
          message: 'User is already a member of this group',
        });
      }

      // For branch groups, check branch restriction
      if (chat.accessControl.branchRestricted && currentUserRole !== 'super_admin') {
        const newUser = await User.findById(newUserId);
        if (!newUser || newUser.branch.toString() !== currentUserBranch.toString()) {
          return res.status(400).json({
            success: false,
            message: 'You can only add users from your branch',
          });
        }
      }

      // Add the new member
      chat.participants.push({
        user: newUserId,
        role: 'member',
        joinedAt: new Date()
      });

      await chat.save();

      const populatedChat = await Chat.findById(chat._id)
        .populate('participants.user', 'name email role')
        .populate('branch', 'name code');

      res.json({
        success: true,
        data: populatedChat,
      });
    } catch (error) {
      console.error('Add group member error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to add group member',
        error: error.message,
      });
    }
  }

  // Remove member from group
  static async removeGroupMember(req, res) {
    try {
      const { chatId } = req.params;
      const { userId: removeUserId } = req.body;
      const currentUserId = req.user.id;

      const chat = await Chat.findById(chatId);
      if (!chat) {
        return res.status(404).json({
          success: false,
          message: 'Chat not found',
        });
      }

      // Check if current user can remove members
      const currentParticipant = chat.participants.find(
        p => p.user.toString() === currentUserId
      );

      if (!currentParticipant || !chat.accessControl.canRemoveMembers.includes(currentParticipant.role)) {
        return res.status(403).json({
          success: false,
          message: 'You do not have permission to remove members',
        });
      }

      // Cannot remove the group creator
      if (chat.createdBy.toString() === removeUserId) {
        return res.status(400).json({
          success: false,
          message: 'Cannot remove the group creator',
        });
      }

      // Remove the member
      chat.participants = chat.participants.filter(
        p => p.user.toString() !== removeUserId
      );

      await chat.save();

      const populatedChat = await Chat.findById(chat._id)
        .populate('participants.user', 'name email role')
        .populate('branch', 'name code');

      res.json({
        success: true,
        data: populatedChat,
      });
    } catch (error) {
      console.error('Remove group member error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to remove group member',
        error: error.message,
      });
    }
  }

  // Get branch groups
  static async getBranchGroups(req, res) {
    try {
      const userId = req.user.id;
      const userBranch = req.user.branch;
      const userRole = req.user.role;

      let query = {
        type: { $in: ['branch_group', 'admin_group'] },
        'participants.user': userId,
        isActive: true,
      };

      // Super admin can see all groups, others see only their branch groups
      if (userRole !== 'super_admin') {
        query.branch = userBranch;
      }

      const groups = await Chat.find(query)
        .populate('participants.user', 'name email role')
        .populate('branch', 'name code')
        .sort({ 'lastMessage.timestamp': -1 });

      res.json({
        success: true,
        data: groups,
      });
    } catch (error) {
      console.error('Get branch groups error:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch branch groups',
        error: error.message,
      });
    }
  }

  // Send message with file attachment
  static async sendMessageWithFile(req, res) {
    try {
      const { chatId } = req.params;
      const { content = '', type, replyTo } = req.body;
      const userId = req.user.id;
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          success: false,
          message: 'No file uploaded',
        });
      }

      // Verify chat exists and user is participant
      const chat = await Chat.findById(chatId);
      if (!chat) {
        // Clean up uploaded file if chat not found
        cleanupChatFile(file.path);
        return res.status(404).json({
          success: false,
          message: 'Chat not found',
        });
      }

      const isParticipant = chat.participants.some(
        p => p.user.toString() === userId
      );

      if (!isParticipant) {
        // Clean up uploaded file if user not participant
        cleanupChatFile(file.path);
        return res.status(403).json({
          success: false,
          message: 'Access denied to this chat',
        });
      }

      // Get file info
      const fileInfo = getChatFileInfo(file);
      const fileUrl = generateFileUrl(req, file.path);
      const messageType = type || getFileType(file.mimetype);

      // For admin groups without a branch, use the Unassigned branch
      const messageBranch = chat.branch || '68da271321fcb1ed4d8e28fe';

      // Create message with file attachment
      const messageData = {
        content: content || file.originalname, // Use filename as content if no content provided
        type: messageType,
        chat: chatId,
        sender: userId,
        branch: messageBranch,
        status: 'delivered',
        media: {
          fileName: fileInfo.fileName,
          fileSize: fileInfo.fileSize,
          mimeType: fileInfo.mimeType,
          fileUrl: fileUrl,
        },
      };

      // Add duration for voice messages (will be updated by client)
      if (messageType === 'voice') {
        messageData.media.duration = req.body.duration || 0;
      }

      if (replyTo) {
        messageData.replyTo = replyTo;
      }

      const message = await Message.create(messageData);

      // Update chat's last message
      await chat.updateLastMessage({
        content: messageType === 'voice' ? '🎵 Voice message' : 
                messageType === 'image' ? '📷 Image' : 
                `📎 ${fileInfo.fileName}`,
        sender: userId,
        type: messageType,
        timestamp: message.createdAt,
      });

      // Populate message for response
      const populatedMessage = await Message.findById(message._id)
        .populate('sender', 'name email role')
        .populate('replyTo', 'content sender type');

      // TODO: Emit real-time event to other participants
      // io.to(chatId).emit('new_message', populatedMessage);

      res.status(201).json({
        success: true,
        data: populatedMessage,
      });
    } catch (error) {
      console.error('Send message with file error:', error);
      
      // Clean up uploaded file on error
      if (req.file) {
        cleanupChatFile(req.file.path);
      }
      
      res.status(500).json({
        success: false,
        message: 'Failed to send message with file',
        error: error.message,
      });
    }
  }

  // Send multiple files at once
  static async sendMultipleFiles(req, res) {
    try {
      const { chatId } = req.params;
      const { content = '', replyTo } = req.body;
      const userId = req.user.id;
      const files = req.files;

      if (!files || files.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No files uploaded',
        });
      }

      // Verify chat exists and user is participant
      const chat = await Chat.findById(chatId);
      if (!chat) {
        // Clean up uploaded files if chat not found
        files.forEach(file => cleanupChatFile(file.path));
        return res.status(404).json({
          success: false,
          message: 'Chat not found',
        });
      }

      const isParticipant = chat.participants.some(
        p => p.user.toString() === userId
      );

      if (!isParticipant) {
        // Clean up uploaded files if user not participant
        files.forEach(file => cleanupChatFile(file.path));
        return res.status(403).json({
          success: false,
          message: 'Access denied to this chat',
        });
      }

      const messages = [];

      // Create a message for each file
      for (const file of files) {
        const fileInfo = getChatFileInfo(file);
        const fileUrl = generateFileUrl(req, file.path);
        const messageType = getFileType(file.mimetype);

        const messageData = {
          content: content || file.originalname,
          type: messageType,
          chat: chatId,
          sender: userId,
          branch: chat.branch,
          status: 'delivered',
          media: {
            fileName: fileInfo.fileName,
            fileSize: fileInfo.fileSize,
            mimeType: fileInfo.mimeType,
            fileUrl: fileUrl,
          },
        };

        if (replyTo) {
          messageData.replyTo = replyTo;
        }

        const message = await Message.create(messageData);
        messages.push(message);
      }

      // Update chat's last message with the last file
      const lastFile = files[files.length - 1];
      const lastFileType = getFileType(lastFile.mimetype);
      
      await chat.updateLastMessage({
        content: files.length > 1 ? 
          `📎 ${files.length} files` :
          lastFileType === 'voice' ? '🎵 Voice message' : 
          lastFileType === 'image' ? '📷 Image' : 
          `📎 ${lastFile.originalname}`,
        sender: userId,
        type: lastFileType,
        timestamp: messages[messages.length - 1].createdAt,
      });

      // Populate messages for response
      const populatedMessages = await Promise.all(
        messages.map(message => 
          Message.findById(message._id)
            .populate('sender', 'name email role')
            .populate('replyTo', 'content sender type')
        )
      );

      // TODO: Emit real-time events to other participants
      // populatedMessages.forEach(message => {
      //   io.to(chatId).emit('new_message', message);
      // });

      res.status(201).json({
        success: true,
        data: populatedMessages,
      });
    } catch (error) {
      console.error('Send multiple files error:', error);
      
      // Clean up uploaded files on error
      if (req.files) {
        req.files.forEach(file => cleanupChatFile(file.path));
      }
      
      res.status(500).json({
        success: false,
        message: 'Failed to send files',
        error: error.message,
      });
    }
  }
}

module.exports = ChatController;