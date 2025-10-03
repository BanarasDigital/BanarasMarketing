const mongoose = require('mongoose');
const { User, Branch } = require('./models');
const bcrypt = require('bcryptjs');

async function debugPasswordIssue() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/lead-management');
    console.log('Connected to MongoDB');

    // Check test@gmail.com user
    const user = await User.findOne({ email: 'test@gmail.com' }).select('+password');
    if (!user) {
      console.log('User test@gmail.com not found');
      return;
    }

    console.log('=== PASSWORD DEBUG ===');
    console.log('User found:', user.email);
    console.log('User role:', user.role);
    console.log('User active:', user.isActive);
    console.log('Password exists:', !!user.password);
    console.log('Password length:', user.password ? user.password.length : 0);
    console.log('Password starts with $2:', user.password ? user.password.startsWith('$2') : false);
    console.log('Raw password hash:', user.password);

    // Test password comparison manually
    console.log('\n=== MANUAL PASSWORD TEST ===');
    const testPassword = 'Abc123';
    console.log('Testing password:', testPassword);
    
    // Direct bcrypt compare
    const directCompare = await bcrypt.compare(testPassword, user.password);
    console.log('Direct bcrypt.compare result:', directCompare);
    
    // Using user method if available
    if (user.comparePassword) {
      const userMethodCompare = await user.comparePassword(testPassword);
      console.log('User.comparePassword result:', userMethodCompare);
    }

    // Test with other common passwords
    const commonPasswords = ['abc123', 'ABC123', 'Abc@123', 'Test123', 'test123'];
    console.log('\n=== TESTING COMMON PASSWORDS ===');
    for (const pwd of commonPasswords) {
      const result = await bcrypt.compare(pwd, user.password);
      console.log(`Password "${pwd}": ${result}`);
    }

    process.exit(0);
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

debugPasswordIssue();