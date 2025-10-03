const mongoose = require('mongoose');
require('dotenv').config();

async function checkLeadAssignments() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const { Lead, Branch, User } = require('./models');

    const leads = await Lead.find().populate('branch', 'name');
    console.log('Lead assignments:');
    leads.forEach(lead => {
      console.log(
        `- ${lead.name} -> ${lead.branch?.name || 'Unassigned'} (${lead.status})`,
      );
    });

    const branches = await Branch.find();
    console.log('\nBranch statistics:');
    for (const branch of branches) {
      await branch.updateStatistics();
      console.log(
        `- ${branch.name}: ${branch.statistics.totalLeads} leads, ${branch.statistics.convertedLeads} converted, ${branch.statistics.totalUsers} users`,
      );
    }

    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkLeadAssignments();
