const mongoose = require('mongoose');
require('dotenv').config();

const leadSchema = new mongoose.Schema({}, { strict: false });
const Lead = mongoose.model('Lead', leadSchema);

async function checkFollowUpLeads() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');
    
    // Check all leads with followUpDate
    const leadsWithFollowUp = await Lead.find({ 
      followUpDate: { $exists: true, $ne: null } 
    }).select('personalInfo.name followUpDate followUpTime status assignedTo');
    
    console.log('Total leads with followUpDate:', leadsWithFollowUp.length);
    
    if (leadsWithFollowUp.length > 0) {
      console.log('\nLeads with follow-up dates:');
      leadsWithFollowUp.forEach((lead, index) => {
        console.log(`${index + 1}. ${lead.personalInfo?.name || 'Unknown'}`);
        console.log(`   Follow-up Date: ${lead.followUpDate}`);
        console.log(`   Follow-up Time: ${lead.followUpTime || 'Not set'}`);
        console.log(`   Status: ${lead.status}`);
        console.log(`   Assigned To: ${lead.assignedTo || 'Not assigned'}`);
        console.log('');
      });
    }
    
    // Check today's follow-ups
    const today = new Date();
    const todayString = today.toISOString().split('T')[0];
    
    const todayLeads = leadsWithFollowUp.filter(lead => {
      const followUpDate = new Date(lead.followUpDate).toISOString().split('T')[0];
      return followUpDate === todayString;
    });
    
    console.log(`Today's follow-up leads (${todayString}):`, todayLeads.length);
    todayLeads.forEach((lead, index) => {
      console.log(`${index + 1}. ${lead.personalInfo?.name || 'Unknown'} - ${lead.followUpDate}`);
    });
    
    // Check tomorrow's follow-ups
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowString = tomorrow.toISOString().split('T')[0];
    
    const tomorrowLeads = leadsWithFollowUp.filter(lead => {
      const followUpDate = new Date(lead.followUpDate).toISOString().split('T')[0];
      return followUpDate === tomorrowString;
    });
    
    console.log(`Tomorrow's follow-up leads (${tomorrowString}):`, tomorrowLeads.length);
    tomorrowLeads.forEach((lead, index) => {
      console.log(`${index + 1}. ${lead.personalInfo?.name || 'Unknown'} - ${lead.followUpDate}`);
    });
    
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkFollowUpLeads();