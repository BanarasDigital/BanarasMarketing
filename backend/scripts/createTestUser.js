const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Branch = require('../models/Branch');

// Connect to MongoDB
mongoose.connect(
  process.env.MONGODB_URI || 'mongodb://localhost:27017/lead_management',
  {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  },
);

const createTestUser = async () => {
  try {
    // Create a super admin user first if it doesn't exist
    let superAdmin = await User.findOne({ role: 'super_admin' });
    if (!superAdmin) {
      const hashedPassword = await bcrypt.hash('admin123', 12);
      superAdmin = new User({
        name: 'Super Admin',
        email: 'admin@example.com',
        password: hashedPassword,
        role: 'super_admin',
        isActive: true,
      });
      await superAdmin.save();
      console.log('Super admin created');
    }

    // First, create a test branch if it doesn't exist
    let testBranch = await Branch.findOne({ name: 'Test Branch' });
    if (!testBranch) {
      testBranch = new Branch({
        name: 'Test Branch',
        code: 'TEST01',
        location: {
          city: 'Test City',
          state: 'Test State',
          country: 'India',
          pincode: '123456',
        },
        contact: {
          phone: '1234567890',
          email: 'test@branch.com',
        },
        address: 'Test Address',
        isActive: true,
        createdBy: superAdmin._id,
      });
      await testBranch.save();
      console.log('Test branch created:', testBranch._id);
    }

    // Delete existing test user if exists
    const existingUser = await User.findOne({ email: 'test@example.com' });
    if (existingUser) {
      await User.deleteOne({ email: 'test@example.com' });
      console.log('Deleted existing test user');
    }

    // Create test user (password will be hashed by model middleware)
    const testUser = new User({
      name: 'Test User',
      email: 'test@example.com',
      password: 'password123', // Plain password - model will hash it
      role: 'sales_user',
      branch: testBranch._id,
      phone: '1234567890',
      isActive: true,
    });

    await testUser.save();
    console.log('Test user created successfully!');
    console.log('Email: test@example.com');
    console.log('Password: password123');
    console.log('Role: sales_user');
  } catch (error) {
    console.error('Error creating test user:', error);
  } finally {
    mongoose.connection.close();
  }
};

createTestUser();
