const axios = require('axios');

const BASE_URL = 'http://localhost:5000/api';

// Test users data
const superAdmin = {
  name: 'Super Admin',
  email: 'admin@example.com',
  password: 'Admin@123',
  role: 'super_admin',
};

const branchAdmin = {
  name: 'Branch Admin',
  email: 'branch@example.com',
  password: 'Branch@123',
  role: 'branch_admin',
};

const salesUser = {
  name: 'Sales User',
  email: 'user@example.com',
  password: 'User@123',
  role: 'sales_user',
};

// Test branch data
const testBranch = {
  name: 'Main Branch',
  code: 'MAIN',
  location: {
    city: 'Mumbai',
    state: 'Maharashtra',
    country: 'India',
    pincode: '400001',
  },
  contact: {
    phone: '9876543210',
    email: 'main@example.com',
    address: 'Main Office, Business District',
  },
  isActive: true,
};

// Function to test server connection
async function testConnection() {
  try {
    console.log('🔌 Testing server connection...');
    const response = await axios.get(`${BASE_URL}/health`);
    console.log('✅ Server is running:', response.data);
    return true;
  } catch (error) {
    console.error('❌ Server connection failed:', error.message);
    return false;
  }
}

// Function to initialize first admin
async function initializeFirstAdmin() {
  try {
    console.log('👤 Initializing first admin...');
    const response = await axios.post(`${BASE_URL}/auth/init`, superAdmin);
    console.log('✅ Super admin created successfully');
    return {
      user: response.data.data.user,
      accessToken: response.data.data.tokens.accessToken,
    };
  } catch (error) {
    if (
      error.response?.status === 400 &&
      error.response?.data?.message?.includes('already initialized')
    ) {
      console.log('ℹ️  System already initialized, logging in...');
      return await loginUser(superAdmin.email, superAdmin.password);
    }
    console.error(
      '❌ Failed to initialize admin:',
      error.response?.data || error.message,
    );
    throw error;
  }
}

// Function to login user
async function loginUser(email, password) {
  try {
    console.log(`🔐 Logging in user: ${email}`);
    const response = await axios.post(`${BASE_URL}/auth/login`, {
      email,
      password,
    });
    console.log('✅ Login successful');
    return {
      user: response.data.data.user,
      accessToken: response.data.data.tokens.accessToken,
    };
  } catch (error) {
    console.error('❌ Login failed:', error.response?.data || error.message);
    throw error;
  }
}

// Function to create branch
async function createBranch(token) {
  try {
    console.log('🏢 Creating test branch...');
    const response = await axios.post(`${BASE_URL}/branches`, testBranch, {
      headers: { Authorization: `Bearer ${token}` },
    });
    console.log('✅ Branch created successfully:', response.data.branch);
    return response.data.branch;
  } catch (error) {
    if (
      error.response?.status === 400 &&
      error.response?.data?.message?.includes('already exists')
    ) {
      console.log('ℹ️  Branch already exists, skipping...');
      return null;
    }
    console.error(
      '❌ Failed to create branch:',
      error.response?.data || error.message,
    );
    throw error;
  }
}

// Function to create user
async function createUser(userData, token) {
  try {
    console.log(`👤 Creating user: ${userData.email}`);
    const response = await axios.post(`${BASE_URL}/auth/register`, userData, {
      headers: { Authorization: `Bearer ${token}` },
    });
    console.log(`✅ User created successfully: ${userData.email}`);
    return response.data.user;
  } catch (error) {
    if (
      error.response?.status === 400 &&
      error.response?.data?.message?.includes('already exists')
    ) {
      console.log(`ℹ️  User ${userData.email} already exists, skipping...`);
      return null;
    }
    console.error(
      `❌ Failed to create user ${userData.email}:`,
      error.response?.data || error.message,
    );
    throw error;
  }
}

// Main initialization function
async function initializeSystem() {
  try {
    // Test connection
    const isConnected = await testConnection();
    if (!isConnected) {
      console.error(
        '❌ Cannot connect to server. Make sure the backend is running.',
      );
      return;
    }

    // Initialize first admin
    const adminAuth = await initializeFirstAdmin();
    const token = adminAuth.accessToken;

    // Create branch
    const branch = await createBranch(token);
    const branchId = branch?._id;

    // Create additional users with branch assignment
    if (branchId) {
      await createUser({ ...branchAdmin, branch: branchId }, token);
      await createUser({ ...salesUser, branch: branchId }, token);
    } else {
      // If branch already exists, get branch list and use the first one
      console.log('🔍 Getting existing branch for user assignment...');
      const branchResponse = await axios.get(`${BASE_URL}/branches`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const existingBranch = branchResponse.data.data.branches[0];
      if (existingBranch) {
        await createUser({ ...branchAdmin, branch: existingBranch._id }, token);
        await createUser({ ...salesUser, branch: existingBranch._id }, token);
      }
    }

    console.log('\n🎉 System initialization completed successfully!');
    console.log('\n📋 Test Users Created:');
    console.log('1. Super Admin: admin@example.com / Admin@123');
    console.log('2. Branch Admin: branch@example.com / Branch@123');
    console.log('3. Sales User: user@example.com / User@123');
    console.log('\n🏢 Test Branch: Main Branch (MAIN)');
  } catch (error) {
    console.error('\n❌ System initialization failed:', error.message);
    process.exit(1);
  }
}

// Run initialization
initializeSystem();
