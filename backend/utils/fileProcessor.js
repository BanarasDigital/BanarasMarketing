const csv = require('csv-parser');
const xlsx = require('xlsx');
const fs = require('fs');
const path = require('path');
const { validateLeadInput } = require('./validation');

// Process CSV file
const processCSV = filePath => {
  return new Promise((resolve, reject) => {
    const results = [];
    const errors = [];
    let rowIndex = 0;

    fs.createReadStream(filePath)
      .pipe(csv())
      .on('data', data => {
        rowIndex++;
        try {
          // Clean and normalize data
          const cleanedData = cleanRowData(data);
          results.push({
            rowIndex,
            data: cleanedData,
            originalData: data,
          });
        } catch (error) {
          errors.push({
            rowIndex,
            error: error.message,
            data,
          });
        }
      })
      .on('end', () => {
        resolve({
          success: true,
          data: results,
          errors,
          totalRows: rowIndex,
        });
      })
      .on('error', error => {
        reject({
          success: false,
          message: 'Error processing CSV file',
          error: error.message,
        });
      });
  });
};

// Process Excel file
const processExcel = filePath => {
  try {
    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0]; // Use first sheet
    const worksheet = workbook.Sheets[sheetName];

    // Convert to JSON
    const jsonData = xlsx.utils.sheet_to_json(worksheet, {
      header: 1,
      defval: '',
    });

    if (jsonData.length === 0) {
      throw new Error('Excel file is empty');
    }

    // Extract headers and data
    const headers = jsonData[0];
    const dataRows = jsonData.slice(1);

    const results = [];
    const errors = [];

    dataRows.forEach((row, index) => {
      const rowIndex = index + 2; // +2 because we start from row 2 (after header)

      try {
        // Convert array to object using headers
        const rowData = {};
        headers.forEach((header, colIndex) => {
          if (header && row[colIndex] !== undefined) {
            rowData[header.toString().trim()] = row[colIndex];
          }
        });

        // Clean and normalize data
        const cleanedData = cleanRowData(rowData);
        results.push({
          rowIndex,
          data: cleanedData,
          originalData: rowData,
        });
      } catch (error) {
        errors.push({
          rowIndex,
          error: error.message,
          data: row,
        });
      }
    });

    return {
      success: true,
      data: results,
      errors,
      totalRows: dataRows.length,
      headers,
    };
  } catch (error) {
    return {
      success: false,
      message: 'Error processing Excel file',
      error: error.message,
    };
  }
};

// Clean and normalize row data
const cleanRowData = rowData => {
  const cleaned = {};

  // Normalize keys (remove spaces, convert to lowercase)
  Object.keys(rowData).forEach(key => {
    const normalizedKey = key
      .toString()
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    const value = rowData[key];

    if (value !== null && value !== undefined && value !== '') {
      cleaned[normalizedKey] = typeof value === 'string' ? value.trim() : value;
    }
  });

  return cleaned;
};

// Map fields from uploaded data to lead schema
const mapFieldsToLeadSchema = (data, fieldMapping) => {
  const mapped = {
    personalInfo: {},
    investmentSize: {},
  };

  // Map basic fields
  const fieldMap = {
    // Personal info mapping
    name: ['name', 'full_name', 'customer_name', 'lead_name'],
    email: ['email', 'email_address', 'mail'],
    phone: ['phone', 'mobile', 'contact', 'phone_number', 'mobile_number'],
    alternatePhone: ['alternate_phone', 'alt_phone', 'secondary_phone'],
    city: ['city', 'location'],
    state: ['state', 'province'],
    country: ['country'],
    pincode: ['pincode', 'zip', 'postal_code'],

    // Lead specific fields
    leadSource: ['lead_source', 'source', 'channel'],
    segment: ['segment', 'category', 'product'],
    status: ['status', 'lead_status'],
    priority: ['priority'],

    // Investment info
    investmentAmount: [
      'investment_amount',
      'amount',
      'investment_size',
      'budget',
    ],
    investmentCurrency: ['currency', 'investment_currency'],
    investmentRemark: ['investment_remark', 'remark', 'notes', 'comment'],

    // Dates
    date: ['date', 'lead_date', 'created_date'],
    followUpDate: ['follow_up_date', 'followup_date', 'next_contact'],
  };

  // Normalize custom field mapping to always use arrays of possible fields
  const normalizeMapping = custom => {
    if (!custom) return null;
    const normalized = {};
    Object.keys(custom).forEach(key => {
      const val = custom[key];
      if (Array.isArray(val)) {
        normalized[key] = val;
      } else if (typeof val === 'string') {
        normalized[key] = [val];
      } else {
        // Unknown shape; ignore and fall back to defaults for that key if present
      }
    });
    return normalized;
  };

  // Use custom field mapping if provided (after normalization), otherwise use default mapping
  const customMapping = normalizeMapping(fieldMapping);
  const mapping = customMapping || fieldMap;

  Object.keys(mapping).forEach(targetField => {
    const possibleFields = mapping[targetField];
    if (!possibleFields) return;

    for (const field of possibleFields) {
      if (data[field] !== undefined) {
        if (targetField.startsWith('investment')) {
          const investmentField = targetField
            .replace('investment', '')
            .toLowerCase();
      if (investmentField === 'amount') {
        // Normalize and parse numeric amount safely without forcing 0 on falsy values
        const rawValue = data[field];
        const rawStr = typeof rawValue === 'number' ? String(rawValue) : String(rawValue || '');
        // Strip non-numeric characters except the first decimal point
        const normalized = rawStr
          .replace(/[^0-9.]/g, '')
          .replace(/(\..*?)\..*/, '$1');
        const parsed = normalized ? parseFloat(normalized) : NaN;
        mapped.investmentSize.amount = Number.isFinite(parsed) ? parsed : undefined;
      } else {
        mapped.investmentSize[investmentField] = data[field];
      }
        } else if (
          [
            'name',
            'email',
            'phone',
            'alternatePhone',
            'city',
            'state',
            'country',
            'pincode',
          ].includes(targetField)
        ) {
          mapped.personalInfo[targetField] = data[field];
        } else {
          mapped[targetField] = data[field];
        }
        break; // Use first matching field
      }
    }
  });

  // Normalize segment values to match enum
  // Valid enum values: ['bank_nifty_option', 'stock_future', 'stock_equity', 'commodity', 'forex', 'crypto', 'mutual_funds', 'other']
  if (mapped.segment) {
    const segmentValue = mapped.segment.toLowerCase().trim();

    // Handle common variations and typos in import data
    if (segmentValue === 'stock_future_' || segmentValue === 'stock_futures') {
      mapped.segment = 'stock_future';
    } else if (
      segmentValue === 'bank_nifty_options' ||
      segmentValue === 'bank_nifty_option'
    ) {
      mapped.segment = 'bank_nifty_option';
    } else if (segmentValue === 'stock_equities' || segmentValue === 'equity') {
      mapped.segment = 'stock_equity';
    } else if (segmentValue === 'commodities') {
      mapped.segment = 'commodity';
    } else if (segmentValue === 'mutual_fund') {
      mapped.segment = 'mutual_funds';
    }
    // Keep original value if it matches valid enum values
    // If no match found, validation will catch it and use 'other' as default
  }

  // Set defaults
  if (!mapped.leadSource) mapped.leadSource = 'other';
  if (!mapped.segment) mapped.segment = 'other';
  if (!mapped.status) mapped.status = 'new';
  if (!mapped.priority) mapped.priority = 'medium';
  if (!mapped.date) mapped.date = new Date();

  // Clean up empty objects
  if (Object.keys(mapped.investmentSize).length === 0) {
    delete mapped.investmentSize;
  }

  return mapped;
};

// Validate mapped lead data
const validateMappedData = mappedData => {
  const { errors, sanitized } = validateLeadInput(mappedData);
  return { errors, sanitized };
};

// Process file based on extension
const processFile = async filePath => {
  const extension = path.extname(filePath).toLowerCase();

  switch (extension) {
    case '.csv':
      return await processCSV(filePath);
    case '.xls':
    case '.xlsx':
      return processExcel(filePath);
    default:
      throw new Error('Unsupported file format');
  }
};

// Get file headers for field mapping
const getFileHeaders = async filePath => {
  const extension = path.extname(filePath).toLowerCase();

  try {
    if (extension === '.csv') {
      return new Promise((resolve, reject) => {
        const headers = [];
        fs.createReadStream(filePath)
          .pipe(csv())
          .on('headers', headerList => {
            resolve(headerList);
          })
          .on('data', () => {
            // We only need headers, so we can stop after first row
          })
          .on('end', () => {
            if (headers.length === 0) {
              // Fallback: read first line manually
              const firstLine = fs
                .readFileSync(filePath, 'utf8')
                .split('\n')[0];
              resolve(
                firstLine.split(',').map(h => h.trim().replace(/"/g, '')),
              );
            }
          })
          .on('error', reject);
      });
    } else if (extension === '.xls' || extension === '.xlsx') {
      const workbook = xlsx.readFile(filePath);
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = xlsx.utils.sheet_to_json(worksheet, { header: 1 });

      if (jsonData.length > 0) {
        return jsonData[0].filter(header => header && header.toString().trim());
      }
      return [];
    } else {
      throw new Error('Unsupported file format');
    }
  } catch (error) {
    throw new Error(`Error reading file headers: ${error.message}`);
  }
};

// Preview file data (first few rows)
const previewFileData = async (filePath, maxRows = 5) => {
  const result = await processFile(filePath);

  if (!result.success) {
    throw new Error(result.message);
  }

  return {
    headers: await getFileHeaders(filePath),
    preview: result.data.slice(0, maxRows),
    totalRows: result.totalRows,
    errors: result.errors.slice(0, 10), // Show first 10 errors
  };
};

module.exports = {
  processFile,
  processCSV,
  processExcel,
  mapFieldsToLeadSchema,
  validateMappedData,
  getFileHeaders,
  previewFileData,
  cleanRowData,
};
