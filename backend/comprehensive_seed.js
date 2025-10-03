const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Import models
const User = require('./models/User');
const Branch = require('./models/Branch');
const Lead = require('./models/Lead');

// Sample data arrays
const indianCities = [
  'Mumbai',
  'Delhi',
  'Bangalore',
  'Hyderabad',
  'Chennai',
  'Kolkata',
  'Pune',
  'Ahmedabad',
  'Jaipur',
  'Surat',
  'Lucknow',
  'Kanpur',
  'Nagpur',
  'Indore',
  'Thane',
  'Bhopal',
  'Visakhapatnam',
  'Pimpri-Chinchwad',
  'Patna',
  'Vadodara',
  'Ghaziabad',
  'Ludhiana',
  'Agra',
  'Nashik',
  'Faridabad',
  'Meerut',
  'Rajkot',
  'Kalyan-Dombivali',
  'Vasai-Virar',
  'Varanasi',
];

const indianStates = [
  'Maharashtra',
  'Delhi',
  'Karnataka',
  'Telangana',
  'Tamil Nadu',
  'West Bengal',
  'Gujarat',
  'Rajasthan',
  'Uttar Pradesh',
  'Madhya Pradesh',
  'Haryana',
  'Punjab',
  'Andhra Pradesh',
  'Bihar',
  'Odisha',
  'Kerala',
  'Jharkhand',
  'Assam',
  'Uttarakhand',
  'Himachal Pradesh',
];

const leadSources = [
  'fb',
  'ig',
  'google',
  'website',
  'referral',
  'cold_call',
  'linkedin',
  'twitter',
  'other',
];
const segments = [
  'bank_nifty_option',
  'stock_future',
  'stock_equity',
  'commodity',
  'forex',
  'crypto',
  'mutual_funds',
  'other',
];
const statuses = [
  'new',
  'in_progress',
  'interested',
  'not_interested',
  'follow_up',
  'converted',
  'dropped',
];
const priorities = ['low', 'medium', 'high', 'urgent'];

const firstNames = [
  'Rahul',
  'Priya',
  'Amit',
  'Sneha',
  'Vikram',
  'Anjali',
  'Rajesh',
  'Pooja',
  'Suresh',
  'Kavita',
  'Arjun',
  'Meera',
  'Kiran',
  'Deepika',
  'Ravi',
  'Sunita',
  'Manoj',
  'Rekha',
  'Sanjay',
  'Nisha',
  'Anil',
  'Geeta',
  'Rohit',
  'Shweta',
  'Ashok',
  'Preeti',
  'Vinod',
  'Seema',
  'Ajay',
  'Ritu',
  'Sachin',
  'Neha',
  'Prakash',
  'Swati',
  'Ramesh',
  'Anita',
  'Nitin',
  'Sonia',
  'Mukesh',
  'Asha',
];

const lastNames = [
  'Sharma',
  'Verma',
  'Gupta',
  'Singh',
  'Kumar',
  'Agarwal',
  'Jain',
  'Patel',
  'Shah',
  'Mehta',
  'Yadav',
  'Mishra',
  'Pandey',
  'Tiwari',
  'Srivastava',
  'Chauhan',
  'Joshi',
  'Saxena',
  'Bansal',
  'Arora',
  'Malhotra',
  'Kapoor',
  'Chopra',
  'Bhatia',
  'Aggarwal',
  'Goel',
  'Mittal',
  'Singhal',
  'Goyal',
  'Jindal',
];

// Utility functions
function getRandomElement(array) {
  return array[Math.floor(Math.random() * array.length)];
}

function getRandomNumber(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generatePhoneNumber() {
  const prefixes = [
    '98',
    '97',
    '96',
    '95',
    '94',
    '93',
    '92',
    '91',
    '90',
    '89',
    '88',
    '87',
    '86',
    '85',
  ];
  const prefix = getRandomElement(prefixes);
  const remaining = Math.floor(Math.random() * 100000000)
    .toString()
    .padStart(8, '0');
  return `+91${prefix}${remaining}`;
}

function generateEmail(firstName, lastName) {
  const domains = [
    'gmail.com',
    'yahoo.com',
    'hotmail.com',
    'outlook.com',
    'rediffmail.com',
  ];
  const domain = getRandomElement(domains);
  const emailPrefix = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${getRandomNumber(1, 999)}`;
  return `${emailPrefix}@${domain}`;
}

function generatePincode() {
  return Math.floor(Math.random() * 900000 + 100000).toString();
}

function getRandomDate(start, end) {
  return new Date(
    start.getTime() + Math.random() * (end.getTime() - start.getTime()),
  );
}

async function comprehensiveSeed() {
  try {
    // Connect to MongoDB
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
      minPoolSize: 5,
    });
    console.log('✅ Connected to MongoDB');

    // Clear existing data
    console.log('🧹 Clearing existing data...');
    await Lead.deleteMany({});
    await User.deleteMany({});
    await Branch.deleteMany({});
    console.log('✅ Existing data cleared');

    console.log('🌱 Starting comprehensive seeding...\n');

    // Step 1: Create Super Admin
    console.log('1️⃣ Creating Super Admin...');

    const adminUser = new User({
      name: 'System Administrator',
      email: 'admin@example.com',
      password: 'Admin@123',
      role: 'super_admin',
      isActive: true,
      emailVerified: true,
    });

    await adminUser.save();
    console.log('✅ Super Admin created successfully');

    // Step 2: Create Multiple Branches
    console.log('\n2️⃣ Creating multiple branches...');
    const branches = [];
    const branchData = [
      {
        name: 'Mumbai Central Branch',
        code: 'MUM001',
        city: 'Mumbai',
        state: 'Maharashtra',
      },
      {
        name: 'Delhi North Branch',
        code: 'DEL001',
        city: 'Delhi',
        state: 'Delhi',
      },
      {
        name: 'Bangalore Tech Branch',
        code: 'BLR001',
        city: 'Bangalore',
        state: 'Karnataka',
      },
      {
        name: 'Chennai South Branch',
        code: 'CHE001',
        city: 'Chennai',
        state: 'Tamil Nadu',
      },
      {
        name: 'Pune West Branch',
        code: 'PUN001',
        city: 'Pune',
        state: 'Maharashtra',
      },
    ];

    for (const branchInfo of branchData) {
      const branch = new Branch({
        name: branchInfo.name,
        code: branchInfo.code,
        location: {
          address: `${getRandomNumber(1, 999)} Business Street`,
          city: branchInfo.city,
          state: branchInfo.state,
          country: 'India',
          pincode: generatePincode(),
        },
        contact: {
          phone: generatePhoneNumber(),
          email: `${branchInfo.code.toLowerCase()}@example.com`,
        },
        isActive: true,
        createdBy: adminUser._id,
      });

      await branch.save();
      branches.push(branch);
      console.log(`✅ ${branch.name} created successfully`);
    }

    // Step 3: Create Branch Admins and Sales Users
    console.log('\n3️⃣ Creating branch admins and sales users...');
    const users = [];

    for (let i = 0; i < branches.length; i++) {
      const branch = branches[i];

      // Create Branch Admin
      const branchAdmin = new User({
        name: `${branch.name} Admin`,
        email: `admin.${branch.code.toLowerCase()}@example.com`,
        password: 'Branch@123',
        role: 'branch_admin',
        branch: branch._id,
        isActive: true,
        emailVerified: true,
      });

      await branchAdmin.save();
      users.push(branchAdmin);

      // Update branch with branch admin
      branch.branchAdmin = branchAdmin._id;
      await branch.save();

      // Create 2-3 Sales Users per branch
      const salesUsersCount = getRandomNumber(2, 3);
      for (let j = 0; j < salesUsersCount; j++) {
        const firstName = getRandomElement(firstNames);
        const lastName = getRandomElement(lastNames);

        const salesUser = new User({
          name: `${firstName} ${lastName}`,
          email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${branch.code.toLowerCase()}@example.com`,
          password: 'User@123',
          role: 'sales_user',
          branch: branch._id,
          isActive: true,
          emailVerified: true,
        });

        await salesUser.save();
        users.push(salesUser);
      }

      console.log(`✅ Users created for ${branch.name}`);
    }

    // Step 4: Create 100 Leads
    console.log('\n4️⃣ Creating 100 leads...');
    const leads = [];
    const salesUsers = users.filter(user => user.role === 'sales_user');

    for (let i = 0; i < 100; i++) {
      const firstName = getRandomElement(firstNames);
      const lastName = getRandomElement(lastNames);
      const city = getRandomElement(indianCities);
      const state = getRandomElement(indianStates);
      const branch = getRandomElement(branches);
      const assignedUser = getRandomElement(
        salesUsers.filter(
          user => user.branch.toString() === branch._id.toString(),
        ),
      );

      const leadDate = getRandomDate(new Date(2024, 0, 1), new Date());

      const lead = new Lead({
        date: leadDate,
        leadSource: getRandomElement(leadSources),
        segment: getRandomElement(segments),
        investmentSize: {
          amount: getRandomNumber(10000, 5000000),
          currency: 'INR',
          remark: `Investment interest in ${getRandomElement(segments).replace('_', ' ')}`,
        },
        personalInfo: {
          name: `${firstName} ${lastName}`,
          email: generateEmail(firstName, lastName),
          phone: generatePhoneNumber(),
          alternatePhone:
            Math.random() > 0.7 ? generatePhoneNumber() : undefined,
          city: city,
          state: state,
          country: 'India',
          pincode: generatePincode(),
        },
        branch: branch._id,
        assignedTo: assignedUser._id,
        status: getRandomElement(statuses),
        priority: getRandomElement(priorities),
        notes: [
          {
            content: `Initial contact made. Customer interested in ${getRandomElement(segments).replace('_', ' ')} trading.`,
            addedBy: assignedUser._id,
            addedAt: leadDate,
            type: 'general',
          },
        ],
        followUpDate:
          Math.random() > 0.5
            ? getRandomDate(
                new Date(),
                new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
              )
            : undefined,
        lastContactDate: getRandomDate(leadDate, new Date()),
        tags: [
          getRandomElement(['hot', 'warm', 'cold', 'priority', 'follow_up']),
        ],
        createdBy: assignedUser._id,
        updatedBy: assignedUser._id,
      });

      // Add conversion data for converted leads
      if (lead.status === 'converted') {
        lead.conversionDate = getRandomDate(leadDate, new Date());
        lead.conversionValue = getRandomNumber(50000, 2000000);
      }

      await lead.save();
      leads.push(lead);

      if ((i + 1) % 20 === 0) {
        console.log(`✅ ${i + 1} leads created...`);
      }
    }

    console.log('\n🎉 Comprehensive seeding completed successfully!');
    console.log('\n📋 Summary:');
    console.log(`✅ 1 Super Admin created`);
    console.log(`✅ ${branches.length} Branches created`);
    console.log(
      `✅ ${users.length} Users created (${users.filter(u => u.role === 'branch_admin').length} Branch Admins + ${users.filter(u => u.role === 'sales_user').length} Sales Users)`,
    );
    console.log(`✅ ${leads.length} Leads created`);

    console.log('\n🔑 Login Credentials:');
    console.log('Super Admin: admin@example.com / Admin@123');

    console.log('\nBranch Admins:');
    users
      .filter(u => u.role === 'branch_admin')
      .forEach(admin => {
        console.log(`${admin.email} / Branch@123`);
      });

    console.log('\nSales Users: [email] / User@123');
    console.log('(All sales users have password: User@123)');

    console.log('\n📊 Lead Distribution:');
    for (const branch of branches) {
      const branchLeads = leads.filter(
        lead => lead.branch.toString() === branch._id.toString(),
      );
      console.log(`${branch.name}: ${branchLeads.length} leads`);
    }
  } catch (error) {
    console.error('❌ Error during comprehensive seeding:', error);
  } finally {
    // Close database connection
    await mongoose.connection.close();
    console.log('\n🔌 Database connection closed');
  }
}

// Run the seeding script
comprehensiveSeed().catch(console.error);
