const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { createServer } = require('http');
const { Server } = require('socket.io');
require('dotenv').config();

const app = express();

// Security middleware
app.use(helmet());

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  // limit each IP to 100 requests per windowMs
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  message: 'Too many requests from this IP, please try again later.',
});
app.use('/api/', limiter);

// CORS configuration (env-driven origins, comma-separated)
const corsOriginsEnv = process.env.CORS_ORIGINS || '';
const corsOrigins = corsOriginsEnv
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      const devWhitelist = [
        'http://localhost:3000',
        'http://localhost:5173',
        'http://192.168.29.132:5000',
        'http://192.168.29.132:3000',
        'http://192.168.29.132:8081',
      ];
      const whitelist = corsOrigins.length > 0 ? corsOrigins : devWhitelist;

      // Allow requests with no origin (like mobile apps or curl)
      if (!origin) return callback(null, true);

      if (whitelist.includes(origin)) {
        return callback(null, true);
      }

      // Allow all origins in development for mobile apps
      if (process.env.NODE_ENV === 'development') {
        return callback(null, true);
      }

      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  }),
);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging middleware
app.use(morgan('combined'));

// Static files for uploads
app.use('/uploads', express.static('uploads'));

// Database connection
mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => console.log('MongoDB connected successfully'))
  .catch(err => console.error('MongoDB connection error:', err));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/leads', require('./routes/leads'));
app.use('/api/branches', require('./routes/branches'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/import', require('./routes/import'));
app.use('/api/distribution', require('./routes/distribution'));
app.use('/api/chat', require('./routes/chat'));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
  });
});

// Import error handling middleware
const { globalErrorHandler, NotFoundError } = require('./middleware/errorHandler');

// 404 handler
app.use((req, res, next) => {
  const error = new NotFoundError(`Route ${req.originalUrl} not found`);
  next(error);
});

// Global error handling middleware
app.use(globalErrorHandler);

// Create HTTP server and Socket.IO instance
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      const devWhitelist = [
        'http://localhost:3000',
        'http://localhost:5173',
        'http://192.168.29.132:5000',
        'http://192.168.29.132:3000',
        'http://192.168.29.132:8081',
      ];
      const corsOriginsEnv = process.env.CORS_ORIGINS || '';
      const corsOrigins = corsOriginsEnv
        .split(',')
        .map(o => o.trim())
        .filter(Boolean);
      const whitelist = corsOrigins.length > 0 ? corsOrigins : devWhitelist;

      // Allow requests with no origin (like mobile apps)
      if (!origin) return callback(null, true);

      if (whitelist.includes(origin)) {
        return callback(null, true);
      }

      // Allow all origins in development for mobile apps
      if (process.env.NODE_ENV === 'development') {
        return callback(null, true);
      }

      callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

// Initialize Socket.IO handler
const SocketHandler = require('./socket/socketHandler');
new SocketHandler(io);

// Make io available globally for other modules
global.io = io;

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0'; // Listen on all interfaces

server.listen(PORT, HOST, () => {
  console.log(`Server running on ${HOST}:${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV}`);
  console.log('Socket.IO server initialized');
});
