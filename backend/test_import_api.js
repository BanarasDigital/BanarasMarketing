const axios = require('axios');

// Test data for rows 6-11 (exact same as user provided)
const testData = [
  {
    date: '2025-09-29',
    leadSource: 'Facebook',
    name: 'Rajesh Kumar',
    email: 'rajesh.kumar@email.com',
    phone: '9876543210',
    city: '',
    segment: 'stock_future_',
  },
  {
    date: '2025-09-29',
    leadSource: 'Google Ads',
    name: 'Priya Sharma',
    email: 'priya.sharma@email.com',
    phone: '9876543211',
    city: 'Mumbai',
    segment: 'bank_nifty_option',
  },
  {
    date: '2025-09-29',
    leadSource: 'Website',
    name: 'Amit Singh',
    email: 'amit.singh@email.com',
    phone: '9876543212',
    city: '',
    segment: 'stock_futures',
  },
  {
    date: '2025-09-29',
    leadSource: 'Referral',
    name: 'Sunita Patel',
    email: 'sunita.patel@email.com',
    phone: '9876543213',
    city: 'Delhi',
    segment: 'commodities',
  },
  {
    date: '2025-09-29',
    leadSource: 'Cold Call',
    name: 'Vikash Gupta',
    email: 'vikash.gupta@email.com',
    phone: '9876543214',
    city: '',
    segment: 'mutual_fund',
  },
  {
    date: '2025-09-29',
    leadSource: 'Social Media',
    name: 'Neha Agarwal',
    email: 'neha.agarwal@email.com',
    phone: '9876543215',
    city: 'Bangalore',
    segment: 'stock_equities',
  },
];

async function testImportAPI() {
  try {
    console.log('Testing import API with rows 6-11 data...\n');

    // First, let's get a valid auth token
    const loginResponse = await axios.post(
      'http://localhost:5000/api/auth/login',
      {
        email: 'admin@example.com',
        password: 'Admin@123',
      },
    );

    const token =
      loginResponse.data.data?.tokens?.accessToken ||
      loginResponse.data.tokens?.accessToken ||
      loginResponse.data.token;
    console.log('✅ Login successful, got auth token');
    console.log('Token:', token ? 'Present' : 'Missing');

    if (!token) {
      console.log(
        'Login response:',
        JSON.stringify(loginResponse.data, null, 2),
      );
      throw new Error('No token found in login response');
    }

    // Get branches to use a valid branch ID
    const branchesResponse = await axios.get(
      'http://localhost:5000/api/branches',
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    console.log(
      'Branches response:',
      JSON.stringify(branchesResponse.data, null, 2),
    );

    const branches =
      branchesResponse.data.data?.branches ||
      branchesResponse.data.data ||
      branchesResponse.data;
    if (!branches || branches.length === 0) {
      throw new Error('No branches found');
    }

    const validBranchId = branches[0]._id;
    console.log(`✅ Got valid branch ID: ${validBranchId}`);

    // Test the import save endpoint
    const importResponse = await axios.post(
      'http://localhost:5000/api/import/save',
      {
        rows: testData,
        branch: validBranchId,
      },
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    console.log('\n📊 Import API Response:');
    console.log('Status:', importResponse.status);
    console.log('Response Data:', JSON.stringify(importResponse.data, null, 2));

    if (importResponse.data.success) {
      console.log(
        `\n✅ Success! Saved ${importResponse.data.data.savedCount} leads`,
      );
      if (
        importResponse.data.data.errors &&
        importResponse.data.data.errors.length > 0
      ) {
        console.log('\n❌ Errors found:');
        importResponse.data.data.errors.forEach((error, index) => {
          console.log(`Row ${error.rowIndex}: ${error.message}`);
        });
      }
    } else {
      console.log('\n❌ Import failed:', importResponse.data.message);
    }
  } catch (error) {
    console.error('\n❌ Error testing import API:');
    if (error.response) {
      console.error('Status:', error.response.status);
      console.error('Response:', JSON.stringify(error.response.data, null, 2));
    } else {
      console.error('Error:', error.message);
    }
  }
}

testImportAPI();
