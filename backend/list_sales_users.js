const mongoose = require('mongoose');
const User = require('./models/User');
const Branch = require('./models/Branch');
require('dotenv').config();

async function listSalesUsers() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Find all sales users
    const salesUsers = await User.find({ role: 'sales_user' })
      .populate('branch', 'name code')
      .select('name email role isActive');

    console.log(`Found ${salesUsers.length} sales users:`);
    console.log('='.repeat(50));

    salesUsers.forEach((user, index) => {
      console.log(`${index + 1}. Name: ${user.name}`);
      console.log(`   Email: ${user.email}`);
      console.log(`   Branch: ${user.branch ? user.branch.name : 'No branch'}`);
      console.log(`   Active: ${user.isActive}`);
      console.log('-'.repeat(30));
    });

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

listSalesUsers();
