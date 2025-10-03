// Seed a single lead so the user can test duplicate verification via Import
// Usage: node backend/scripts/seed_duplicate_test_lead.js
// Load env from backend/.env explicitly
require('dotenv').config({
  path: require('path').resolve(__dirname, '..', '.env'),
});
const mongoose = require('mongoose');

const User = require('../models/User');
const Branch = require('../models/Branch');
const Lead = require('../models/Lead');

// Provided data from user
const INPUT = {
  amount: 100000,
  city: 'margao',
  date: '2025-09-29',
  email: 'sm007dxb@gmail.com',
  id: 'fallback_1759123237771_12',
  interested: 'Yes',
  name: 'Sayed Mansoor',
  phone: '919579906985',
  product: 'nifty/stock_option',
  source: 'Facebook',
  state: 'Goa',
};

function mapSource(src) {
  if (!src) return 'other';
  const s = src.toLowerCase();
  if (s.includes('facebook') || s === 'fb') return 'fb';
  if (s.includes('instagram') || s === 'ig') return 'ig';
  if (s.includes('google')) return 'google';
  if (s.includes('website')) return 'website';
  if (s.includes('referral')) return 'referral';
  if (s.includes('call')) return 'cold_call';
  if (s.includes('linkedin')) return 'linkedin';
  if (s.includes('twitter')) return 'twitter';
  return 'other';
}

async function ensureAdminUser() {
  let admin = await User.findOne({ role: 'super_admin', isActive: true });
  if (admin) return admin;
  // Create a minimal super admin if none exists
  admin = new User({
    name: 'Seed Admin',
    email: 'seed.admin@example.com',
    password: 'Seed@123',
    role: 'super_admin',
    isActive: true,
  });
  await admin.save();
  return admin;
}

async function ensureBranch(admin) {
  let branch = await Branch.findOne({ isActive: true });
  if (branch) return branch;
  branch = new Branch({
    name: 'Default Branch',
    code: 'DEF',
    location: {
      city: INPUT.city || 'Margao',
      state: INPUT.state || 'Goa',
      country: 'India',
    },
    contact: {
      phone: INPUT.phone,
      email: INPUT.email,
      address: 'Auto-created by seed script',
    },
    settings: {
      autoAssignLeads: false,
      leadSources: [
        'fb',
        'ig',
        'google',
        'website',
        'referral',
        'cold_call',
        'other',
      ],
      segments: [
        'bank_nifty_option',
        'stock_future',
        'stock_equity',
        'commodity',
        'forex',
        'crypto',
        'other',
      ],
    },
    createdBy: admin._id,
  });
  await branch.save();
  return branch;
}

async function main() {
  try {
    if (!process.env.MONGODB_URI) {
      console.error(
        'MONGODB_URI not set in environment. Please configure backend/.env',
      );
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const admin = await ensureAdminUser();
    console.log('Using admin user:', admin.email);
    const branch = await ensureBranch(admin);
    console.log('Using branch:', branch.name, `(code: ${branch.code})`);

    // Check if lead already exists by phone
    const existing = await Lead.findOne({ 'personalInfo.phone': INPUT.phone });
    if (existing) {
      console.log('Lead already exists with phone:', INPUT.phone);
      console.log('Existing Lead ID:', existing._id.toString());
      process.exit(0);
    }

    const lead = new Lead({
      date: new Date(INPUT.date),
      leadSource: mapSource(INPUT.source),
      segment: 'other',
      investmentSize: {
        amount: INPUT.amount,
        currency: 'INR',
        remark: 'Seeded for duplicate verification test',
      },
      personalInfo: {
        name: INPUT.name,
        email: INPUT.email,
        phone: INPUT.phone,
        city: INPUT.city,
        state: INPUT.state,
        country: 'India',
      },
      branch: branch._id,
      status:
        INPUT.interested && INPUT.interested.toLowerCase() === 'yes'
          ? 'interested'
          : 'new',
      priority: 'medium',
      notes: [
        {
          content: `Product: ${INPUT.product} | Source: ${INPUT.source}`,
          addedBy: admin._id,
          type: 'general',
        },
      ],
      tags: [INPUT.product.toLowerCase(), mapSource(INPUT.source)],
      importBatch: 'manual_seed_duplicate_test',
      isActive: true,
      createdBy: admin._id,
    });

    await lead.save();
    console.log('Lead inserted successfully');
    console.log({
      id: lead._id.toString(),
      name: lead.personalInfo.name,
      phone: lead.personalInfo.phone,
      email: lead.personalInfo.email,
    });
    process.exit(0);
  } catch (err) {
    console.error('Error seeding lead:', err);
    process.exit(1);
  }
}

main();
