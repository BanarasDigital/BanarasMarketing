const mongoose = require('mongoose');
require('dotenv').config();

// Import models
const { Lead, Branch } = require('./models');

async function checkLeads() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Count total leads
    const totalLeads = await Lead.countDocuments();
    console.log(`\n📊 Total Leads in Database: ${totalLeads}`);

    // Count leads by status
    const statusCounts = await Lead.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]);

    console.log('\n📈 Leads by Status:');
    statusCounts.forEach(status => {
      console.log(`  ${status._id}: ${status.count}`);
    });

    // Count leads by branch
    const branchCounts = await Lead.aggregate([
      {
        $lookup: {
          from: 'branches',
          localField: 'branch',
          foreignField: '_id',
          as: 'branchInfo',
        },
      },
      {
        $group: {
          _id: '$branch',
          branchName: { $first: '$branchInfo.name' },
          count: { $sum: 1 },
        },
      },
    ]);

    console.log('\n🏢 Leads by Branch:');
    branchCounts.forEach(branch => {
      const branchName =
        branch.branchName && branch.branchName.length > 0
          ? branch.branchName[0]
          : 'Unknown';
      console.log(`  ${branchName}: ${branch.count}`);
    });

    // Get recent leads (last 10) with correct field access
    const recentLeads = await Lead.find()
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('branch', 'name')
      .select('personalInfo status branch createdAt');

    console.log('\n🕒 Recent Leads (Last 10):');
    recentLeads.forEach((lead, index) => {
      const name = lead.personalInfo?.name || 'No Name';
      const email = lead.personalInfo?.email || 'No Email';
      const phone = lead.personalInfo?.phone || 'No Phone';
      console.log(
        `  ${index + 1}. ${name} | ${email} | ${phone} | ${lead.status} | ${lead.branch?.name || 'No Branch'} | ${lead.createdAt}`,
      );
    });

    // Check for unassigned leads with proper field access
    const unassignedLeads = await Lead.find({ status: 'unassigned' })
      .populate('branch', 'name')
      .select('personalInfo branch createdAt leadSource segment');

    console.log(`\n🔄 Unassigned Leads: ${unassignedLeads.length}`);
    unassignedLeads.forEach((lead, index) => {
      const name = lead.personalInfo?.name || 'No Name';
      const email = lead.personalInfo?.email || 'No Email';
      const phone = lead.personalInfo?.phone || 'No Phone';
      const city = lead.personalInfo?.city || 'No City';
      console.log(
        `  ${index + 1}. ${name} | ${email} | ${phone} | ${city} | ${lead.leadSource} | ${lead.segment} | ${lead.branch?.name || 'No Branch'}`,
      );
    });
  } catch (error) {
    console.error('Error checking leads:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\n✅ Disconnected from MongoDB');
  }
}

checkLeads();
