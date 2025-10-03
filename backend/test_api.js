const mongoose = require('mongoose');
require('dotenv').config();

async function testAPI() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const { Branch } = require('./models');

    console.log('Testing getAllBranches API logic...');

    // Simulate the getAllBranches API call
    const branches = await Branch.find({ isActive: true });

    console.log(`Found ${branches.length} branches`);

    // Update statistics for each branch (as done in the API)
    for (const branch of branches) {
      await branch.updateStatistics();
      console.log(
        `${branch.name}: ${branch.statistics.totalLeads} leads, ${branch.statistics.convertedLeads} converted, ${branch.statistics.totalUsers} users`,
      );
    }

    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

testAPI();
