const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Branch = require('./models/Branch');
require('dotenv').config();

async function verifyPassword() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Find the first sales user
    const user = await User.findOne({ role: 'sales_user' }).select('+password');

    if (!user) {
      console.log('No sales user found');
      return;
    }

    console.log('User found:', user.name);
    console.log('Email:', user.email);

    // Test password comparison
    const testPassword = 'User@123';
    console.log('Testing password:', testPassword);

    // Direct bcrypt compare
    const isMatch = await bcrypt.compare(testPassword, user.password);
    console.log('Direct bcrypt compare result:', isMatch);

    // Using user's comparePassword method
    const isMatchMethod = await user.comparePassword(testPassword);
    console.log('User method compare result:', isMatchMethod);

    // Test with wrong password
    const wrongPassword = 'WrongPassword';
    const isWrongMatch = await bcrypt.compare(wrongPassword, user.password);
    console.log('Wrong password test:', isWrongMatch);

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

verifyPassword();
