const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Import models
const User = require('./models/User');
const Branch = require('./models/Branch');

async function seedUsers() {
  try {
    // Connect to MongoDB
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 30000, // 30 seconds
      socketTimeoutMS: 45000, // 45 seconds
      maxPoolSize: 10,
      minPoolSize: 5,
    });
    console.log('✅ Connected to MongoDB');

    // Check if users already exist
    const existingUsers = await User.countDocuments();
    if (existingUsers > 0) {
      console.log(
        `⚠️  Found ${existingUsers} existing users. Skipping seeding to avoid duplicates.`,
      );
      console.log(
        'If you want to recreate users, please clear the database first.',
      );
      return;
    }

    console.log('🌱 Starting user seeding...\n');

    // Step 1: Create Super Admin
    console.log('1️⃣ Creating Super Admin...');
    const hashedAdminPassword = await bcrypt.hash('Admin@123', 12);

    const adminUser = new User({
      name: 'System Administrator',
      email: 'admin@example.com',
      password: hashedAdminPassword,
      role: 'super_admin',
      isActive: true,
      emailVerified: true,
    });

    await adminUser.save();
    console.log('✅ Super Admin created successfully');

    // Step 2: Create a default branch
    console.log('\n2️⃣ Creating default branch...');
    const defaultBranch = new Branch({
      name: 'Main Branch',
      code: 'MAIN001',
      location: {
        address: '123 Business Street',
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
        pincode: '400001',
      },
      contact: {
        phone: '+91-9876543210',
        email: 'main@example.com',
      },
      isActive: true,
      createdBy: adminUser._id,
    });

    await defaultBranch.save();
    console.log('✅ Default branch created successfully');

    // Step 3: Create Branch Admin
    console.log('\n3️⃣ Creating Branch Admin...');
    const hashedBranchPassword = await bcrypt.hash('Branch@123', 12);

    const branchAdmin = new User({
      name: 'Branch Administrator',
      email: 'branch@example.com',
      password: hashedBranchPassword,
      role: 'branch_admin',
      branch: defaultBranch._id,
      isActive: true,
      emailVerified: true,
    });

    await branchAdmin.save();
    console.log('✅ Branch Admin created successfully');

    // Update branch with branch admin
    defaultBranch.branchAdmin = branchAdmin._id;
    await defaultBranch.save();

    // Step 4: Create Sales User
    console.log('\n4️⃣ Creating Sales User...');
    const hashedUserPassword = await bcrypt.hash('User@123', 12);

    const salesUser = new User({
      name: 'Sales Representative',
      email: 'user@example.com',
      password: hashedUserPassword,
      role: 'sales_user',
      branch: defaultBranch._id,
      isActive: true,
      emailVerified: true,
    });

    await salesUser.save();
    console.log('✅ Sales User created successfully');

    console.log('\n🎉 User seeding completed successfully!');
    console.log('\n📋 Summary:');
    console.log('Super Admin: admin@example.com / Admin@123');
    console.log('Branch Admin: branch@example.com / Branch@123');
    console.log('Sales User: user@example.com / User@123');
    console.log(
      `Default Branch: ${defaultBranch.name} (${defaultBranch.code})`,
    );
  } catch (error) {
    console.error('❌ Error seeding users:', error);
  } finally {
    // Close database connection
    await mongoose.connection.close();
    console.log('\n🔌 Database connection closed');
  }
}

// Run the seeding script
seedUsers().catch(console.error);
