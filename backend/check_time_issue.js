const mongoose = require('mongoose');
require('dotenv').config();

// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/leadmanagement')
  .then(() => {
    console.log('Connected to MongoDB');
    checkTimeIssue();
  })
  .catch(err => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  });

async function checkTimeIssue() {
  try {
    const Lead = require('./models/Lead');
    
    // Find KamalChordia lead
    const lead = await Lead.findOne({ 
      'personalInfo.name': 'KamalChordia' 
    });
    
    if (lead) {
      console.log('Lead found:', lead.personalInfo.name);
      console.log('Follow up date (raw):', lead.followUpDate);
      console.log('Follow up date (ISO):', lead.followUpDate.toISOString());
      console.log('Follow up date (local):', lead.followUpDate.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));
      console.log('Hours:', lead.followUpDate.getHours());
      console.log('Minutes:', lead.followUpDate.getMinutes());
      
      // Check if followUpTime field exists
      console.log('Follow up time field:', lead.followUpTime);
      
      // Show what time it should be
      const expectedTime = new Date(lead.followUpDate);
      expectedTime.setHours(12, 0, 0, 0); // Set to 12 PM
      console.log('Expected 12 PM time:', expectedTime.toISOString());
      console.log('Expected 12 PM local:', expectedTime.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));
      
    } else {
      console.log('KamalChordia lead not found');
    }
    
    mongoose.connection.close();
  } catch (error) {
    console.error('Error:', error);
    mongoose.connection.close();
  }
}