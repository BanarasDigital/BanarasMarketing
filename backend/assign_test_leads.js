const mongoose = require('mongoose');
require('dotenv').config();

async function assignLeadsTobranches() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const { Lead, Branch } = require('./models');

    // Get all branches except "Unassigned"
    const branches = await Branch.find({
      isActive: true,
      name: { $ne: 'Unassigned' },
    });
    console.log(`Found ${branches.length} active branches`);

    // Get leads from "Unassigned" branch
    const unassignedBranch = await Branch.findOne({ name: 'Unassigned' });
    const unassignedLeads = await Lead.find({
      branch: unassignedBranch?._id,
    }).limit(10); // Get first 10 leads from unassigned branch

    console.log(`Found ${unassignedLeads.length} unassigned leads`);

    if (branches.length === 0 || unassignedLeads.length === 0) {
      console.log('No branches or leads found to assign');
      process.exit(0);
    }

    // Assign leads to branches in round-robin fashion
    for (let i = 0; i < unassignedLeads.length; i++) {
      const lead = unassignedLeads[i];
      const branch = branches[i % branches.length];

      lead.branch = branch._id;
      lead.status = i % 3 === 0 ? 'converted' : 'new'; // Make every 3rd lead converted
      await lead.save();

      console.log(
        `Assigned lead "${lead.name}" to branch "${branch.name}" with status "${lead.status}"`,
      );
    }

    // Update statistics for all branches
    for (const branch of branches) {
      await branch.updateStatistics();
      console.log(`Updated statistics for branch "${branch.name}"`);
    }

    console.log('✅ Lead assignment completed');
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

assignLeadsTobranches();
