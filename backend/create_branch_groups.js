const mongoose = require('mongoose');
require('dotenv').config();

// Import models individually
const Chat = require('./models/Chat');
const Branch = require('./models/Branch');
const User = require('./models/User');

async function createBranchDefaultGroups() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    // Get all branches
    const branches = await Branch.find({ isActive: true });
    console.log(`Found ${branches.length} active branches`);

    for (const branch of branches) {
      console.log(`\nProcessing branch: ${branch.name} (${branch.code})`);

      // Check if default group already exists
      const existingGroup = await Chat.findBranchDefaultGroup(branch._id);
      if (existingGroup) {
        console.log(`Default group already exists for ${branch.name}`);
        continue;
      }

      // Find branch admin to create the group
      const branchAdmin = await User.findOne({
        branch: branch._id,
        role: 'branch_admin',
        isActive: true,
      });

      if (!branchAdmin) {
        console.log(`No branch admin found for ${branch.name}, skipping...`);
        continue;
      }

      // Create default group
      const defaultGroup = await Chat.createBranchDefaultGroup(
        branch._id,
        branchAdmin._id,
        branch.name
      );

      console.log(`Created default group for ${branch.name}: ${defaultGroup.title}`);

      // Add all branch users to the group
      const branchUsers = await User.find({
        branch: branch._id,
        isActive: true,
        role: { $in: ['branch_admin', 'sales_user'] },
      });

      for (const user of branchUsers) {
        if (user._id.toString() !== branchAdmin._id.toString()) {
          await defaultGroup.addParticipant(user._id, 'member');
          console.log(`Added ${user.name} to ${branch.name} group`);
        }
      }

      console.log(`✅ Completed setup for ${branch.name} with ${branchUsers.length} members`);
    }

    console.log('\n🎉 All branch default groups created successfully!');
  } catch (error) {
    console.error('Error creating branch groups:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
  }
}

// Run the script
createBranchDefaultGroups();