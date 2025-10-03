const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Ensure chat uploads directory exists
const chatUploadsDir = path.join(__dirname, '../uploads/chat');
if (!fs.existsSync(chatUploadsDir)) {
  fs.mkdirSync(chatUploadsDir, { recursive: true });
}

// Create subdirectories for different file types
const subdirs = ['attachments', 'voice', 'images'];
subdirs.forEach(subdir => {
  const subdirPath = path.join(chatUploadsDir, subdir);
  if (!fs.existsSync(subdirPath)) {
    fs.mkdirSync(subdirPath, { recursive: true });
  }
});

// Configure storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    let subdir = 'attachments'; // default
    
    if (file.mimetype.startsWith('audio/')) {
      subdir = 'voice';
    } else if (file.mimetype.startsWith('image/')) {
      subdir = 'images';
    }
    
    const destPath = path.join(chatUploadsDir, subdir);
    cb(null, destPath);
  },
  filename: (req, file, cb) => {
    // Generate unique filename with timestamp and random suffix
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const extension = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, extension);
    cb(null, `${baseName}-${uniqueSuffix}${extension}`);
  },
});

// File filter for chat attachments
const chatFileFilter = (req, file, cb) => {
  // Allowed file types for chat
  const allowedMimes = [
    // Images
    'image/jpeg',
    'image/jpg', 
    'image/png',
    'image/gif',
    'image/webp',
    
    // Documents
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/csv',
    
    // Audio (for voice messages)
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/webm',
    'audio/aac',
    'audio/m4a',
    
    // Video
    'video/mp4',
    'video/webm',
    'video/ogg',
    
    // Archives
    'application/zip',
    'application/x-rar-compressed',
    'application/x-7z-compressed',
  ];

  const allowedExtensions = [
    // Images
    '.jpg', '.jpeg', '.png', '.gif', '.webp',
    
    // Documents
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv',
    
    // Audio
    '.mp3', '.wav', '.ogg', '.webm', '.aac', '.m4a',
    
    // Video
    '.mp4', '.webm', '.ogv',
    
    // Archives
    '.zip', '.rar', '.7z'
  ];

  const fileExtension = path.extname(file.originalname).toLowerCase();

  if (
    allowedMimes.includes(file.mimetype) ||
    allowedExtensions.includes(fileExtension)
  ) {
    cb(null, true);
  } else {
    cb(new Error(`File type not allowed: ${file.mimetype || fileExtension}`), false);
  }
};

// Configure multer for chat files
const chatUpload = multer({
  storage: storage,
  fileFilter: chatFileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB for chat files
    files: 5, // Allow up to 5 files at once
  },
});

// Upload single file
const uploadSingleChatFile = (fieldName = 'file') => {
  return chatUpload.single(fieldName);
};

// Upload multiple files
const uploadMultipleChatFiles = (fieldName = 'files', maxCount = 5) => {
  return chatUpload.array(fieldName, maxCount);
};

// Get file type based on mimetype
const getFileType = (mimetype) => {
  if (mimetype.startsWith('image/')) return 'image';
  if (mimetype.startsWith('audio/')) return 'voice';
  if (mimetype.startsWith('video/')) return 'video';
  return 'file';
};

// Generate file URL
const generateFileUrl = (req, filePath) => {
  const relativePath = path.relative(path.join(__dirname, '../uploads'), filePath);
  return `${req.protocol}://${req.get('host')}/uploads/${relativePath.replace(/\\/g, '/')}`;
};

// Clean up file
const cleanupChatFile = (filePath) => {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
    return false;
  } catch (error) {
    console.error('Error cleaning up file:', error);
    return false;
  }
};

// Get file info
const getChatFileInfo = (file) => {
  return {
    fileName: file.originalname,
    fileSize: file.size,
    mimeType: file.mimetype,
    filePath: file.path,
    type: getFileType(file.mimetype),
  };
};

// Validate file exists
const validateChatFileExists = (filePath) => {
  return fs.existsSync(filePath);
};

module.exports = {
  uploadSingleChatFile,
  uploadMultipleChatFiles,
  getFileType,
  generateFileUrl,
  cleanupChatFile,
  getChatFileInfo,
  validateChatFileExists,
  chatUploadsDir,
};