const mongoose = require('mongoose');
const User = require('./models/User');
const Branch = require('./models/Branch');
require('dotenv').config();

async function checkUser() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Find the specific user
    const user = await User.findOne({
      email: 'kiran.aggarwal.mum001@example.com',
    })
      .populate('branch', 'name code')
      .select('+password');

    if (user) {
      console.log('User found:');
      console.log('Name:', user.name);
      console.log('Email:', user.email);
      console.log('Role:', user.role);
      console.log('Branch:', user.branch?.name);
      console.log('Is Active:', user.isActive);
      console.log('Password Hash exists:', !!user.password);
      console.log('Password Hash length:', user.password?.length);
    } else {
      console.log('User NOT found in database');

      // Let's check all users with similar email pattern
      const similarUsers = await User.find({
        email: { $regex: 'kiran.*mum001', $options: 'i' },
      }).select('name email role');

      console.log('\nSimilar users found:');
      similarUsers.forEach(u => {
        console.log(`- ${u.name} (${u.email}) - ${u.role}`);
      });
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkUser();
