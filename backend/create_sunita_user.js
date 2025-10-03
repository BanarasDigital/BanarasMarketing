const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const User = require('./models/User');
const Branch = require('./models/Branch');

async function createSunitaUser() {
  try {
    // Connect to MongoDB
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 45000,
    });
    console.log('✅ Connected to MongoDB');

    // Find a branch to assign Sunita to (let's use Mumbai branch)
    const mumbaiBranch = await Branch.findOne({ code: 'MUM001' });
    if (!mumbaiBranch) {
      console.log(
        '❌ Mumbai branch not found. Please run comprehensive_seed.js first.',
      );
      return;
    }

    // Check if Sunita user already exists
    const existingUser = await User.findOne({
      email: 'sunita.sharma@example.com',
    });
    if (existingUser) {
      console.log('✅ Sunita user already exists:');
      console.log(`   Name: ${existingUser.name}`);
      console.log(`   Email: ${existingUser.email}`);
      console.log(`   Role: ${existingUser.role}`);
      console.log(`   Password: User@123`);
      return;
    }

    // Create Sunita user
    const sunitaUser = new User({
      name: 'Sunita Sharma',
      email: 'sunita.sharma@example.com',
      password: 'User@123',
      role: 'sales_user',
      branch: mumbaiBranch._id,
      isActive: true,
      emailVerified: true,
    });

    await sunitaUser.save();

    console.log('✅ Sunita user created successfully!');
    console.log('🔑 Login Credentials:');
    console.log('   Email: sunita.sharma@example.com');
    console.log('   Password: User@123');
    console.log(`   Branch: ${mumbaiBranch.name}`);
    console.log('   Role: sales_user');
  } catch (error) {
    console.error('❌ Error creating Sunita user:', error.message);
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Database connection closed');
  }
}

createSunitaUser();
