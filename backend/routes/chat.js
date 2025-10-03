const express = require('express');
const { body, param, query } = require('express-validator');
const ChatController = require('../controllers/ChatController');
const { authenticate } = require('../middleware/auth');
const { uploadSingleChatFile, uploadMultipleChatFiles } = require('../utils/chatFileUpload');
const router = express.Router();

// Validation middleware
const validateSendMessage = [
  body('content')
    .trim()
    .isLength({ min: 1, max: 2000 })
    .withMessage('Message content must be between 1 and 2000 characters'),
  body('type')
    .optional()
    .isIn(['text', 'image', 'file', 'voice'])
    .withMessage('Invalid message type'),
  body('replyTo')
    .optional()
    .isMongoId()
    .withMessage('Invalid reply message ID'),
];

const validateCreateGroupChat = [
  body('title')
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Group title must be between 1 and 100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters'),
  body('participants')
    .isArray({ min: 1 })
    .withMessage('At least one participant is required'),
  body('participants.*')
    .isMongoId()
    .withMessage('Invalid participant ID'),
];

const validateMongoId = [
  param('chatId').isMongoId().withMessage('Invalid chat ID'),
];

const validateMessageId = [
  param('messageId').isMongoId().withMessage('Invalid message ID'),
];

const validateLeadId = [
  param('leadId').isMongoId().withMessage('Invalid lead ID'),
];

const validatePagination = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
];

// Apply auth middleware to all routes
router.use(authenticate);

// Chat routes
router.get(
  '/',
  validatePagination,
  ChatController.getUserChats
);

router.get(
  '/unread-count',
  ChatController.getUnreadCount
);

router.get(
  '/lead/:leadId',
  validateLeadId,
  ChatController.getOrCreateLeadChat
);

router.post(
  '/group',
  validateCreateGroupChat,
  ChatController.createGroupChat
);

router.get(
  '/:chatId/messages',
  validateMongoId,
  validatePagination,
  ChatController.getChatMessages
);

router.post(
  '/:chatId/messages',
  validateMongoId,
  validateSendMessage,
  ChatController.sendMessage
);

router.post(
  '/messages/:messageId/reaction',
  validateMessageId,
  body('emoji')
    .trim()
    .isLength({ min: 1, max: 10 })
    .withMessage('Emoji is required'),
  ChatController.addReaction
);

// Branch group management routes
router.post(
  '/branch-group',
  [
    body('title')
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Title is required and must be between 1-100 characters'),
    body('description')
      .optional()
      .trim()
      .isLength({ max: 500 })
      .withMessage('Description must be less than 500 characters'),
    body('participantIds')
      .optional()
      .isArray()
      .withMessage('Participant IDs must be an array'),
    body('participantIds.*')
      .optional()
      .isMongoId()
      .withMessage('Each participant ID must be a valid MongoDB ID'),
  ],
  ChatController.createBranchGroup
);

router.post(
  '/admin-group',
  [
    body('title')
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Title is required and must be between 1-100 characters'),
    body('description')
      .optional()
      .trim()
      .isLength({ max: 500 })
      .withMessage('Description must be less than 500 characters'),
    body('participantIds')
      .optional()
      .isArray()
      .withMessage('Participant IDs must be an array'),
    body('participantIds.*')
      .optional()
      .isMongoId()
      .withMessage('Each participant ID must be a valid MongoDB ID'),
  ],
  ChatController.createAdminGroup
);

router.get(
  '/branch-groups',
  ChatController.getBranchGroups
);

router.post(
  '/:chatId/add-member',
  [
    validateMongoId,
    body('userId')
      .isMongoId()
      .withMessage('User ID must be a valid MongoDB ID'),
  ],
  ChatController.addGroupMember
);

router.post(
  '/:chatId/remove-member',
  [
    validateMongoId,
    body('userId')
      .isMongoId()
      .withMessage('User ID must be a valid MongoDB ID'),
  ],
  ChatController.removeGroupMember
);

// File upload routes
router.post(
  '/:chatId/upload-file',
  validateMongoId,
  uploadSingleChatFile('file'),
  ChatController.sendMessageWithFile
);

router.post(
  '/:chatId/upload-files',
  validateMongoId,
  uploadMultipleChatFiles('files', 5),
  ChatController.sendMultipleFiles
);

// Voice message upload route
router.post(
  '/:chatId/upload-voice',
  validateMongoId,
  uploadSingleChatFile('file'),
  ChatController.sendMessageWithFile
);

module.exports = router;