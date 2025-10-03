const fs = require('fs').promises;
const path = require('path');

class ErrorLoggingService {
  constructor() {
    this.logDir = path.join(__dirname, '../logs');
    this.errorLogFile = path.join(this.logDir, 'errors.log');
    this.criticalLogFile = path.join(this.logDir, 'critical.log');
    this.ensureLogDirectory();
  }

  async ensureLogDirectory() {
    try {
      await fs.access(this.logDir);
    } catch (error) {
      await fs.mkdir(this.logDir, { recursive: true });
    }
  }

  formatLogEntry(level, error, context = {}) {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level,
      message: error.message || error,
      stack: error.stack,
      context,
      environment: process.env.NODE_ENV || 'development',
      pid: process.pid,
    };

    return JSON.stringify(logEntry) + '\n';
  }

  async writeToFile(filePath, content) {
    try {
      await fs.appendFile(filePath, content);
    } catch (writeError) {
      console.error('Failed to write to log file:', writeError);
    }
  }

  async logError(error, context = {}) {
    const logEntry = this.formatLogEntry('ERROR', error, context);
    await this.writeToFile(this.errorLogFile, logEntry);
    
    // Also log to console in development
    if (process.env.NODE_ENV === 'development') {
      console.error('Error logged:', error.message, context);
    }
  }

  async logCritical(error, context = {}) {
    const logEntry = this.formatLogEntry('CRITICAL', error, context);
    await this.writeToFile(this.criticalLogFile, logEntry);
    await this.writeToFile(this.errorLogFile, logEntry);
    
    // Always log critical errors to console
    console.error('CRITICAL ERROR:', error.message, context);
    
    // In production, you might want to send alerts here
    if (process.env.NODE_ENV === 'production') {
      this.sendAlert(error, context);
    }
  }

  async logWarning(message, context = {}) {
    const logEntry = this.formatLogEntry('WARNING', { message }, context);
    await this.writeToFile(this.errorLogFile, logEntry);
  }

  async logInfo(message, context = {}) {
    const logEntry = this.formatLogEntry('INFO', { message }, context);
    await this.writeToFile(this.errorLogFile, logEntry);
  }

  sendAlert(error, context) {
    // Placeholder for alert system integration
    // In a real application, you might integrate with:
    // - Email services
    // - Slack/Discord webhooks
    // - SMS services
    // - Error tracking services (Sentry, Bugsnag, etc.)
    
    console.error('ALERT: Critical error occurred', {
      error: error.message,
      context,
      timestamp: new Date().toISOString(),
    });
  }

  // Get recent error logs for monitoring dashboard
  async getRecentErrors(limit = 100) {
    try {
      const data = await fs.readFile(this.errorLogFile, 'utf8');
      const lines = data.trim().split('\n').slice(-limit);
      return lines.map(line => {
        try {
          return JSON.parse(line);
        } catch (parseError) {
          return { raw: line, parseError: parseError.message };
        }
      });
    } catch (error) {
      return [];
    }
  }

  // Get error statistics
  async getErrorStats(hours = 24) {
    try {
      const errors = await this.getRecentErrors(1000);
      const cutoffTime = new Date(Date.now() - hours * 60 * 60 * 1000);
      
      const recentErrors = errors.filter(error => 
        error.timestamp && new Date(error.timestamp) > cutoffTime
      );

      const stats = {
        total: recentErrors.length,
        critical: recentErrors.filter(e => e.level === 'CRITICAL').length,
        errors: recentErrors.filter(e => e.level === 'ERROR').length,
        warnings: recentErrors.filter(e => e.level === 'WARNING').length,
        timeRange: `${hours} hours`,
      };

      return stats;
    } catch (error) {
      return { error: 'Failed to generate stats' };
    }
  }

  // Clean old logs (call this periodically)
  async cleanOldLogs(daysToKeep = 30) {
    try {
      const cutoffTime = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000);
      
      for (const logFile of [this.errorLogFile, this.criticalLogFile]) {
        try {
          const data = await fs.readFile(logFile, 'utf8');
          const lines = data.trim().split('\n');
          
          const recentLines = lines.filter(line => {
            try {
              const logEntry = JSON.parse(line);
              return new Date(logEntry.timestamp) > cutoffTime;
            } catch {
              return true; // Keep unparseable lines
            }
          });

          await fs.writeFile(logFile, recentLines.join('\n') + '\n');
        } catch (error) {
          console.error(`Failed to clean log file ${logFile}:`, error);
        }
      }
    } catch (error) {
      console.error('Failed to clean old logs:', error);
    }
  }
}

// Create singleton instance
const errorLoggingService = new ErrorLoggingService();

module.exports = errorLoggingService;