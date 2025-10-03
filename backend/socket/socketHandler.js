const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Chat = require('../models/Chat');
const Message = require('../models/Message');

class SocketHandler {
  constructor(io) {
    this.io = io;
    this.connectedUsers = new Map(); // userId -> socketId
    this.userSockets = new Map(); // socketId -> userId
    
    this.setupMiddleware();
    this.setupEventHandlers();
  }
  
  setupMiddleware() {
    // Authentication middleware for socket connections
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
        
        if (!token) {
          return next(new Error('Authentication token required'));
        }
        
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.id).select('-password');
        
        if (!user || !user.isActive) {
          return next(new Error('Invalid or inactive user'));
        }
        
        socket.userId = user._id.toString();
        socket.user = user;
        next();
      } catch (error) {
        console.error('Socket authentication error:', error);
        next(new Error('Authentication failed'));
      }
    });
  }
  
  setupEventHandlers() {
    this.io.on('connection', (socket) => {
      console.log(`User ${socket.user.name} connected with socket ${socket.id}`);
      
      // Store user connection
      this.connectedUsers.set(socket.userId, socket.id);
      this.userSockets.set(socket.id, socket.userId);
      
      // Join user to their personal room
      socket.join(`user_${socket.userId}`);
      
      // Join user to their branch room
      if (socket.user.branch) {
        socket.join(`branch_${socket.user.branch}`);
      }
      
      // Handle joining chat rooms
      socket.on('join_chat', async (chatId) => {
        try {
          const chat = await Chat.findById(chatId);
          if (!chat) {
            socket.emit('error', { message: 'Chat not found' });
            return;
          }
          
          // Verify user is participant
          const isParticipant = chat.participants.some(
            p => p.user.toString() === socket.userId
          );
          
          if (!isParticipant) {
            socket.emit('error', { message: 'Access denied to this chat' });
            return;
          }
          
          socket.join(`chat_${chatId}`);
          socket.emit('joined_chat', { chatId });
          
          // Update user's last seen
          await chat.updateLastSeen(socket.userId);
          
          console.log(`User ${socket.user.name} joined chat ${chatId}`);
        } catch (error) {
          console.error('Join chat error:', error);
          socket.emit('error', { message: 'Failed to join chat' });
        }
      });
      
      // Handle leaving chat rooms
      socket.on('leave_chat', (chatId) => {
        socket.leave(`chat_${chatId}`);
        socket.emit('left_chat', { chatId });
        console.log(`User ${socket.user.name} left chat ${chatId}`);
      });
      
      // Handle sending messages
      socket.on('send_message', async (data) => {
        try {
          const { chatId, content, type = 'text', replyTo } = data;
          
          // Verify chat access
          const chat = await Chat.findById(chatId);
          if (!chat) {
            socket.emit('error', { message: 'Chat not found' });
            return;
          }
          
          const isParticipant = chat.participants.some(
            p => p.user.toString() === socket.userId
          );
          
          if (!isParticipant) {
            socket.emit('error', { message: 'Access denied to this chat' });
            return;
          }
          
          // Create message
          let branchId = chat.branch || socket.user.branch;
          
          // If still no branch (e.g., super admin in cross-branch group), 
          // find a branch from chat participants
          if (!branchId) {
            const populatedChat = await Chat.findById(chatId).populate('participants.user', 'branch');
            const participantWithBranch = populatedChat.participants.find(p => p.user.branch);
            branchId = participantWithBranch?.user.branch;
          }
          
          // Final fallback: use first available branch
          if (!branchId) {
            const Branch = require('../models/Branch');
            const firstBranch = await Branch.findOne({ isActive: true });
            branchId = firstBranch?._id;
          }
          
          const messageData = {
            content,
            type,
            chat: chatId,
            sender: socket.userId,
            branch: branchId,
            status: 'delivered',
          };
          
          if (replyTo) {
            messageData.replyTo = replyTo;
          }
          
          const message = await Message.create(messageData);
          
          // Update chat's last message
          await chat.updateLastMessage({
            content,
            sender: socket.userId,
            type,
            timestamp: message.createdAt,
          });
          
          // Populate message
          const populatedMessage = await Message.findById(message._id)
            .populate('sender', 'name email role')
            .populate('replyTo', 'content sender type');
          
          // Emit to all chat participants
          this.io.to(`chat_${chatId}`).emit('new_message', populatedMessage);
          
          // Send push notification to offline users
          await this.sendPushNotifications(chat, populatedMessage);
          
          console.log(`Message sent in chat ${chatId} by ${socket.user.name}`);
        } catch (error) {
          console.error('Send message error:', error);
          socket.emit('error', { message: 'Failed to send message' });
        }
      });
      
      // Handle typing indicators
      socket.on('typing_start', (chatId) => {
        socket.to(`chat_${chatId}`).emit('user_typing', {
          userId: socket.userId,
          userName: socket.user.name,
          chatId,
        });
      });
      
      socket.on('typing_stop', (chatId) => {
        socket.to(`chat_${chatId}`).emit('user_stopped_typing', {
          userId: socket.userId,
          chatId,
        });
      });
      
      // Handle message reactions
      socket.on('add_reaction', async (data) => {
        try {
          const { messageId, emoji } = data;
          
          const message = await Message.findById(messageId);
          if (!message) {
            socket.emit('error', { message: 'Message not found' });
            return;
          }
          
          // Verify chat access
          const chat = await Chat.findById(message.chat);
          const isParticipant = chat.participants.some(
            p => p.user.toString() === socket.userId
          );
          
          if (!isParticipant) {
            socket.emit('error', { message: 'Access denied' });
            return;
          }
          
          await message.addReaction(socket.userId, emoji);
          
          // Emit to all chat participants
          this.io.to(`chat_${message.chat}`).emit('message_reaction', {
            messageId,
            userId: socket.userId,
            userName: socket.user.name,
            emoji,
            action: 'add',
          });
        } catch (error) {
          console.error('Add reaction error:', error);
          socket.emit('error', { message: 'Failed to add reaction' });
        }
      });
      
      // Handle message read receipts
      socket.on('mark_messages_read', async (chatId) => {
        try {
          // Mark all unread messages as read
          await Message.updateMany(
            {
              chat: chatId,
              'readBy.user': { $ne: socket.userId },
              sender: { $ne: socket.userId },
              isDeleted: false,
            },
            {
              $push: {
                readBy: {
                  user: socket.userId,
                  readAt: new Date(),
                },
              },
            }
          );
          
          // Update chat last seen
          const chat = await Chat.findById(chatId);
          if (chat) {
            await chat.updateLastSeen(socket.userId);
          }
          
          // Emit read receipt to other participants
          socket.to(`chat_${chatId}`).emit('messages_read', {
            userId: socket.userId,
            userName: socket.user.name,
            chatId,
            readAt: new Date(),
          });
        } catch (error) {
          console.error('Mark messages read error:', error);
          socket.emit('error', { message: 'Failed to mark messages as read' });
        }
      });
      
      // Handle user status updates
      socket.on('update_status', (status) => {
        // Broadcast user status to their contacts
        socket.broadcast.emit('user_status_update', {
          userId: socket.userId,
          status,
          lastSeen: new Date(),
        });
      });
      
      // Handle disconnection
      socket.on('disconnect', () => {
        console.log(`User ${socket.user.name} disconnected`);
        
        // Remove from connected users
        this.connectedUsers.delete(socket.userId);
        this.userSockets.delete(socket.id);
        
        // Broadcast user offline status
        socket.broadcast.emit('user_status_update', {
          userId: socket.userId,
          status: 'offline',
          lastSeen: new Date(),
        });
      });
      
      // Handle errors
      socket.on('error', (error) => {
        console.error('Socket error:', error);
      });
    });
  }
  
  // Send push notifications to offline users
  async sendPushNotifications(chat, message) {
    try {
      const offlineParticipants = chat.participants.filter(
        p => !this.connectedUsers.has(p.user.toString()) && 
             p.user.toString() !== message.sender.toString()
      );
      
      // TODO: Implement push notification service
      // For now, just log
      if (offlineParticipants.length > 0) {
        console.log(`Would send push notification to ${offlineParticipants.length} offline users`);
      }
    } catch (error) {
      console.error('Push notification error:', error);
    }
  }
  
  // Get online users in a chat
  getOnlineUsersInChat(chatId) {
    const room = this.io.sockets.adapter.rooms.get(`chat_${chatId}`);
    if (!room) return [];
    
    const onlineUsers = [];
    for (const socketId of room) {
      const userId = this.userSockets.get(socketId);
      if (userId) {
        onlineUsers.push(userId);
      }
    }
    
    return onlineUsers;
  }
  
  // Send message to specific user
  sendToUser(userId, event, data) {
    const socketId = this.connectedUsers.get(userId);
    if (socketId) {
      this.io.to(socketId).emit(event, data);
      return true;
    }
    return false;
  }
  
  // Send message to all users in a branch
  sendToBranch(branchId, event, data) {
    this.io.to(`branch_${branchId}`).emit(event, data);
  }
}

module.exports = SocketHandler;