require('dotenv').config();
const mongoose = require('mongoose');
const Lead = require('./models/Lead');

async function debugTimeDisplay() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Find the KamalChordia lead
    const lead = await Lead.findOne({ 'personalInfo.name': 'KamalChordia' });
    
    if (lead) {
      console.log('\n=== LEAD TIME DEBUG ===');
      console.log('Lead Name:', lead.personalInfo.name);
      console.log('Raw followUpDate:', lead.followUpDate);
      console.log('followUpDate toString():', lead.followUpDate.toString());
      console.log('followUpDate toISOString():', lead.followUpDate.toISOString());
      
      console.log('\n=== UTC VALUES ===');
      console.log('UTC Hours:', lead.followUpDate.getUTCHours());
      console.log('UTC Minutes:', lead.followUpDate.getUTCMinutes());
      
      console.log('\n=== LOCAL VALUES ===');
      console.log('Local Hours:', lead.followUpDate.getHours());
      console.log('Local Minutes:', lead.followUpDate.getMinutes());
      
      console.log('\n=== DISPLAY FORMATS ===');
      // Dashboard format (UTC)
      const utcHours = lead.followUpDate.getUTCHours();
      const utcMinutes = lead.followUpDate.getUTCMinutes();
      const period = utcHours >= 12 ? 'PM' : 'AM';
      const displayHours = utcHours % 12 || 12;
      const displayMinutes = utcMinutes.toString().padStart(2, '0');
      console.log('Dashboard Display (UTC):', `${displayHours}:${displayMinutes} ${period}`);
      
      // Edit screen format
      const editDisplayTime = `${displayHours}:${displayMinutes} ${period}`;
      console.log('Edit Screen Display:', editDisplayTime);
      
      // Check if hours and minutes are 0 (midnight)
      if (utcHours === 0 && utcMinutes === 0) {
        console.log('WARNING: Time is midnight (00:00) - this might show as 12:00 AM');
      }
      
    } else {
      console.log('KamalChordia lead not found');
    }
    
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
  }
}

debugTimeDisplay();