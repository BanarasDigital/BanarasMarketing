const validator = require('validator');

// Email validation
const isValidEmail = email => {
  return validator.isEmail(email);
};

// Phone validation (supports international formats)
const isValidPhone = phone => {
  const phoneRegex = /^[\+]?[1-9][\d]{0,15}$/;
  return phoneRegex.test(phone.replace(/\s+/g, ''));
};

// Password strength validation
const isValidPassword = password => {
  // At least 6 characters, contains at least one letter and one number
  const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&]{6,}$/;
  return passwordRegex.test(password);
};

// Sanitize string input
const sanitizeString = str => {
  if (typeof str !== 'string') return str;
  return validator.escape(str.trim());
};

// Escape regex special characters to prevent regex injection
const escapeRegex = string => {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

// Create safe search query
const createSafeSearchQuery = (searchTerm, fields) => {
  if (!searchTerm || typeof searchTerm !== 'string') {
    return {};
  }

  // Sanitize and escape the search term
  const sanitizedTerm = escapeRegex(searchTerm.trim());

  if (sanitizedTerm.length === 0) {
    return {};
  }

  // Create $or query with escaped regex
  return {
    $or: fields.map(field => ({
      [field]: { $regex: sanitizedTerm, $options: 'i' },
    })),
  };
};

// Validate and sanitize user input
const validateUserInput = data => {
  const errors = [];
  const sanitized = {};

  // Name validation
  if (!data.name || data.name.trim().length === 0) {
    errors.push('Name is required');
  } else if (data.name.trim().length > 100) {
    errors.push('Name cannot exceed 100 characters');
  } else {
    sanitized.name = sanitizeString(data.name);
  }

  // Email validation
  if (!data.email || !isValidEmail(data.email)) {
    errors.push('Valid email is required');
  } else {
    sanitized.email = data.email.toLowerCase().trim();
  }

  // Password validation (only for new users or password changes)
  if (data.password !== undefined) {
    if (!isValidPassword(data.password)) {
      errors.push(
        'Password must be at least 6 characters and contain at least one letter and one number',
      );
    } else {
      sanitized.password = data.password;
    }
  }

  // Phone validation
  if (data.phone && !isValidPhone(data.phone)) {
    errors.push('Valid phone number is required');
  } else if (data.phone) {
    sanitized.phone = data.phone.replace(/\s+/g, '');
  }

  // Role validation
  const validRoles = ['super_admin', 'branch_admin', 'sales_user'];
  if (data.role && !validRoles.includes(data.role)) {
    errors.push('Invalid role specified');
  } else if (data.role) {
    sanitized.role = data.role;
  }

  // Branch validation
  if (data.branch !== undefined) {
    if (data.branch === null || data.branch === '') {
      // Allow null/empty for super_admin role
      sanitized.branch = null;
    } else if (typeof data.branch === 'string' && data.branch.length === 24) {
      // Valid ObjectId format
      sanitized.branch = data.branch;
    } else {
      errors.push('Invalid branch ID format');
    }
  }

  // Status validation
  if (data.isActive !== undefined) {
    sanitized.isActive = Boolean(data.isActive);
  }

  return { errors, sanitized };
};

// Validate and sanitize lead input
const validateLeadInput = data => {
  const errors = [];
  const sanitized = {};

  // Personal info validation (optional for updates)
  if (data.personalInfo !== undefined && !data.personalInfo) {
    errors.push('Personal information is required');
    return { errors, sanitized };
  }

  if (data.personalInfo) {
    const personalInfo = {};

    // Name validation
    if (!data.personalInfo.name || data.personalInfo.name.trim().length === 0) {
      errors.push('Name is required');
    } else if (data.personalInfo.name.trim().length > 100) {
      errors.push('Name cannot exceed 100 characters');
    } else {
      personalInfo.name = sanitizeString(data.personalInfo.name);
    }

    // Email validation
    if (!data.personalInfo.email || !isValidEmail(data.personalInfo.email)) {
      errors.push('Valid email is required');
    } else {
      personalInfo.email = data.personalInfo.email.toLowerCase().trim();
    }

    // Phone validation
    if (!data.personalInfo.phone || !isValidPhone(data.personalInfo.phone)) {
      errors.push('Valid phone number is required');
    } else {
      personalInfo.phone = data.personalInfo.phone.replace(/\s+/g, '');
    }

    // City validation (optional)
    if (data.personalInfo.city && data.personalInfo.city.trim().length > 0) {
      personalInfo.city = sanitizeString(data.personalInfo.city);
    }

    // Optional fields
    if (data.personalInfo.alternatePhone) {
      if (!isValidPhone(data.personalInfo.alternatePhone)) {
        errors.push('Valid alternate phone number required');
      } else {
        personalInfo.alternatePhone = data.personalInfo.alternatePhone.replace(
          /\s+/g,
          '',
        );
      }
    }

    if (data.personalInfo.state) {
      personalInfo.state = sanitizeString(data.personalInfo.state);
    }

    if (data.personalInfo.country) {
      personalInfo.country = sanitizeString(data.personalInfo.country);
    }

    if (data.personalInfo.pincode) {
      if (!/^\d{6}$/.test(data.personalInfo.pincode)) {
        errors.push('Valid 6-digit pincode required');
      } else {
        personalInfo.pincode = data.personalInfo.pincode;
      }
    }

    sanitized.personalInfo = personalInfo;
  }

  // Lead source validation (optional for updates)
  const validSources = [
    'fb',
    'ig',
    'google',
    'website',
    'referral',
    'cold_call',
    'linkedin',
    'twitter',
    'other',
  ];
  if (data.leadSource !== undefined) {
    if (!data.leadSource || !validSources.includes(data.leadSource.toLowerCase())) {
      errors.push('Valid lead source is required');
    } else {
      sanitized.leadSource = data.leadSource.toLowerCase();
    }
  }

  // Segment validation (optional for updates)
  const validSegments = [
    'bank_nifty_option',
    'stock_future',
    'stock_equity',
    'commodity',
    'forex',
    'crypto',
    'mutual_funds',
    'other',
  ];
  if (data.segment !== undefined) {
    if (!data.segment || !validSegments.includes(data.segment.toLowerCase())) {
      errors.push('Valid segment is required');
    } else {
      sanitized.segment = data.segment.toLowerCase();
    }
  }

  // Investment size validation
  if (data.investmentSize) {
    const investmentSize = {};

    if (data.investmentSize.amount !== undefined) {
      const amount = parseFloat(data.investmentSize.amount);
      if (isNaN(amount) || amount < 0) {
        errors.push('Investment amount must be a positive number');
      } else {
        investmentSize.amount = amount;
      }
    }

    if (data.investmentSize.currency) {
      const validCurrencies = ['INR', 'USD', 'EUR', 'GBP'];
      if (
        !validCurrencies.includes(data.investmentSize.currency.toUpperCase())
      ) {
        errors.push('Invalid currency');
      } else {
        investmentSize.currency = data.investmentSize.currency.toUpperCase();
      }
    }

    if (data.investmentSize.remark) {
      if (data.investmentSize.remark.length > 500) {
        errors.push('Investment remark cannot exceed 500 characters');
      } else {
        investmentSize.remark = sanitizeString(data.investmentSize.remark);
      }
    }

    sanitized.investmentSize = investmentSize;
  }

  // Status validation
  const validStatuses = [
    'new',
    'in_progress',
    'interested',
    'not_interested',
    'follow_up',
    'converted',
    'dropped',
  ];
  if (data.status && !validStatuses.includes(data.status.toLowerCase())) {
    errors.push('Invalid status');
  } else if (data.status) {
    sanitized.status = data.status.toLowerCase();
  }

  // Priority validation
  const validPriorities = ['low', 'medium', 'high', 'urgent'];
  if (data.priority && !validPriorities.includes(data.priority.toLowerCase())) {
    errors.push('Invalid priority');
  } else if (data.priority) {
    sanitized.priority = data.priority.toLowerCase();
  }

  // Follow-up date validation
  if (data.followUpDate) {
    const followUpDate = new Date(data.followUpDate);
    if (isNaN(followUpDate.getTime())) {
      errors.push('Invalid follow-up date');
    } else {
      sanitized.followUpDate = followUpDate;
    }
  }

  // Tags validation
  if (data.tags && Array.isArray(data.tags)) {
    sanitized.tags = data.tags
      .map(tag => sanitizeString(tag).toLowerCase())
      .filter(tag => tag.length > 0);
  }

  return { errors, sanitized };
};

// Validate branch input
const validateBranchInput = data => {
  const errors = [];
  const sanitized = {};

  // Name validation
  if (!data.name || data.name.trim().length === 0) {
    errors.push('Branch name is required');
  } else if (data.name.trim().length > 100) {
    errors.push('Branch name cannot exceed 100 characters');
  } else {
    sanitized.name = sanitizeString(data.name);
  }

  // Code validation (OPTIONAL)
  if (data.code && data.code.trim().length > 0) {
    if (data.code.trim().length > 20) {
      errors.push('Branch code cannot exceed 20 characters');
    } else {
      sanitized.code = data.code.trim();
    }
  }

  // Location validation (OPTIONAL)
  if (data.location) {
    const location = {};

    if (data.location.city && data.location.city.trim().length > 0) {
      if (data.location.city.trim().length > 100) {
        errors.push('City cannot exceed 100 characters');
      } else {
        location.city = sanitizeString(data.location.city);
      }
    }

    if (data.location.state && data.location.state.trim().length > 0) {
      if (data.location.state.trim().length > 100) {
        errors.push('State cannot exceed 100 characters');
      } else {
        location.state = sanitizeString(data.location.state);
      }
    }

    if (data.location.address && data.location.address.trim().length > 0) {
      if (data.location.address.trim().length > 500) {
        errors.push('Address cannot exceed 500 characters');
      } else {
        location.address = sanitizeString(data.location.address);
      }
    }

    if (data.location.country) {
      location.country = sanitizeString(data.location.country);
    }

    if (data.location.pincode) {
      if (!/^\d{6}$/.test(data.location.pincode)) {
        errors.push('Valid 6-digit pincode required');
      } else {
        location.pincode = data.location.pincode;
      }
    }

    // Only add location if it has some data
    if (Object.keys(location).length > 0) {
      sanitized.location = location;
    }
  }

  // Contact validation
  if (data.contact) {
    const contact = {};

    if (data.contact.phone && !isValidPhone(data.contact.phone)) {
      errors.push('Valid phone number required');
    } else if (data.contact.phone) {
      contact.phone = data.contact.phone.replace(/\s+/g, '');
    }

    if (data.contact.email && !isValidEmail(data.contact.email)) {
      errors.push('Valid email required');
    } else if (data.contact.email) {
      contact.email = data.contact.email.toLowerCase().trim();
    }

    if (data.contact.address) {
      if (data.contact.address.length > 500) {
        errors.push('Address cannot exceed 500 characters');
      } else {
        contact.address = sanitizeString(data.contact.address);
      }
    }

    sanitized.contact = contact;
  }

  return { errors, sanitized };
};

module.exports = {
  isValidEmail,
  isValidPhone,
  isValidPassword,
  sanitizeString,
  escapeRegex,
  createSafeSearchQuery,
  validateUserInput,
  validateLeadInput,
  validateBranchInput,
};