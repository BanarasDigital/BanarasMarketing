const mongoose = require('mongoose');
require('dotenv').config();
const { User, Lead } = require('./models');

async function checkTestUser() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');
    
    // Find test user
    const testUser = await User.findOne({ email: 'test@gmail.com' }).populate('branch');
    if (testUser) {
      console.log('Test User Details:');
      console.log('- ID:', testUser._id);
      console.log('- Name:', testUser.name);
      console.log('- Email:', testUser.email);
      console.log('- Role:', testUser.role);
      console.log('- Branch:', testUser.branch?.name || 'No branch');
      console.log('- Branch ID:', testUser.branch?._id || 'No branch ID');
      console.log('- Active:', testUser.isActive);
      
      // Check leads assigned to this user
      const userLeads = await Lead.find({ assignedTo: testUser._id });
      console.log('\nLeads assigned to this user:', userLeads.length);
      
      if (userLeads.length > 0) {
        console.log('Lead details:');
        userLeads.forEach((lead, index) => {
          console.log(`${index + 1}. ${lead.personalInfo.name} - ${lead.status}`);
        });
      }
      
      // Check all leads in user's branch
      if (testUser.branch) {
        const branchLeads = await Lead.find({ branch: testUser.branch._id });
        console.log(`\nTotal leads in ${testUser.branch.name} branch:`, branchLeads.length);
      }
    } else {
      console.log('User test@gmail.com not found');
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
  }
}

checkTestUser();