const mongoose = require('mongoose');

// Custom error classes
class AppError extends Error {
  constructor(message, statusCode, errorCode = null) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message, errors = {}) {
    super(message, 422, 'VALIDATION_ERROR');
    this.errors = errors;
  }
}

class AuthenticationError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

class AuthorizationError extends AppError {
  constructor(message = 'Access denied') {
    super(message, 403, 'AUTHORIZATION_ERROR');
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND_ERROR');
  }
}

class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super(message, 409, 'CONFLICT_ERROR');
  }
}

class RateLimitError extends AppError {
  constructor(message = 'Too many requests') {
    super(message, 429, 'RATE_LIMIT_ERROR');
  }
}

// Error logging utility
const errorLoggingService = require('../services/errorLoggingService');

const logError = async (error, req = null) => {
  const errorLog = {
    timestamp: new Date().toISOString(),
    message: error.message,
    stack: error.stack,
    statusCode: error.statusCode || 500,
    errorCode: error.errorCode || 'INTERNAL_ERROR',
    isOperational: error.isOperational || false,
  };

  if (req) {
    errorLog.request = {
      method: req.method,
      url: req.originalUrl,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      userId: req.user?.id,
      body: req.method !== 'GET' ? req.body : undefined,
      query: req.query,
    };
  }

  // Log based on severity
  if (error.statusCode >= 500) {
    console.error('🚨 CRITICAL ERROR:', JSON.stringify(errorLog, null, 2));
  } else if (error.statusCode >= 400) {
    console.warn('⚠️  CLIENT ERROR:', JSON.stringify(errorLog, null, 2));
  } else {
    console.log('ℹ️  INFO:', JSON.stringify(errorLog, null, 2));
  }

  // Log to file system for persistence and monitoring
  try {
    if (error.statusCode >= 500) {
      await errorLoggingService.logCritical(error, {
        statusCode: error.statusCode,
        request: errorLog.request,
      });
    } else {
      await errorLoggingService.logError(error, {
        statusCode: error.statusCode,
        request: errorLog.request,
      });
    }
  } catch (loggingError) {
    console.error('Failed to log error to service:', loggingError);
  }
};

// Handle different types of errors
const handleCastErrorDB = (err) => {
  const message = `Invalid ${err.path}: ${err.value}`;
  return new ValidationError(message);
};

const handleDuplicateFieldsDB = (err) => {
  const field = Object.keys(err.keyValue)[0];
  const value = err.keyValue[field];
  const message = `${field} '${value}' already exists`;
  return new ConflictError(message);
};

const handleValidationErrorDB = (err) => {
  const errors = Object.values(err.errors).reduce((acc, error) => {
    acc[error.path] = error.message;
    return acc;
  }, {});
  
  return new ValidationError('Validation failed', errors);
};

const handleJWTError = () => {
  return new AuthenticationError('Invalid token. Please log in again.');
};

const handleJWTExpiredError = () => {
  return new AuthenticationError('Your token has expired. Please log in again.');
};

// Send error response
const sendErrorDev = (err, req, res) => {
  // Log error for development
  logError(err, req);

  res.status(err.statusCode).json({
    success: false,
    error: {
      message: err.message,
      statusCode: err.statusCode,
      errorCode: err.errorCode,
      stack: err.stack,
      errors: err.errors,
    },
    request: {
      method: req.method,
      url: req.originalUrl,
    },
  });
};

const sendErrorProd = (err, req, res) => {
  // Log error for production
  logError(err, req);

  // Operational, trusted error: send message to client
  if (err.isOperational) {
    const response = {
      success: false,
      message: err.message,
      errorCode: err.errorCode,
    };

    // Include validation errors if present
    if (err.errors) {
      response.errors = err.errors;
    }

    res.status(err.statusCode).json(response);
  } else {
    // Programming or other unknown error: don't leak error details
    res.status(500).json({
      success: false,
      message: 'Something went wrong!',
      errorCode: 'INTERNAL_ERROR',
    });
  }
};

// Main error handling middleware
const globalErrorHandler = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  let error = { ...err };
  error.message = err.message;

  // Handle specific error types
  if (error.name === 'CastError') error = handleCastErrorDB(error);
  if (error.code === 11000) error = handleDuplicateFieldsDB(error);
  if (error.name === 'ValidationError') error = handleValidationErrorDB(error);
  if (error.name === 'JsonWebTokenError') error = handleJWTError();
  if (error.name === 'TokenExpiredError') error = handleJWTExpiredError();

  // Send appropriate response based on environment
  if (process.env.NODE_ENV === 'development') {
    sendErrorDev(error, req, res);
  } else {
    sendErrorProd(error, req, res);
  }
};

// Async error wrapper
const catchAsync = (fn) => {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
};

// Handle unhandled promise rejections
process.on('unhandledRejection', (err, promise) => {
  console.error('🚨 UNHANDLED PROMISE REJECTION:', err.message);
  console.error('Promise:', promise);
  
  // Close server gracefully
  process.exit(1);
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  console.error('🚨 UNCAUGHT EXCEPTION:', err.message);
  console.error('Stack:', err.stack);
  
  // Close server gracefully
  process.exit(1);
});

module.exports = {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  globalErrorHandler,
  catchAsync,
  logError,
};