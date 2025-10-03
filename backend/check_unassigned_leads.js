const mongoose = require('mongoose');
require('dotenv').config();

// Import models
const { Lead } = require('./models');

async function checkUnassignedLeads() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Get all unassigned leads with full data
    const unassignedLeads = await Lead.find({ status: 'unassigned' })
      .populate('branch', 'name')
      .sort({ createdAt: -1 });

    console.log(`\n🔄 Found ${unassignedLeads.length} Unassigned Leads:\n`);

    unassignedLeads.forEach((lead, index) => {
      console.log(`--- Lead ${index + 1} ---`);
      console.log(`ID: ${lead._id}`);
      console.log(`Name: ${lead.name || 'NOT SET'}`);
      console.log(`Email: ${lead.email || 'NOT SET'}`);
      console.log(`Phone: ${lead.phone || 'NOT SET'}`);
      console.log(`Status: ${lead.status}`);
      console.log(`Branch: ${lead.branch?.name || 'No Branch'}`);
      console.log(`Source: ${lead.source || 'NOT SET'}`);
      console.log(`Lead Source: ${lead.leadSource || 'NOT SET'}`);
      console.log(`Segment: ${lead.segment || 'NOT SET'}`);
      console.log(`Created: ${lead.createdAt}`);
      console.log(`Raw Data:`, JSON.stringify(lead.toObject(), null, 2));
      console.log('\n' + '='.repeat(50) + '\n');
    });
  } catch (error) {
    console.error('Error checking unassigned leads:', error);
  } finally {
    await mongoose.disconnect();
    console.log('✅ Disconnected from MongoDB');
  }
}

checkUnassignedLeads();
