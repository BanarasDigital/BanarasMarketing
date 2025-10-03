const axios = require('axios');

async function testLeadDetails() {
    try {
        console.log('Testing Lead Details API...');
        
        // First login to get token
        const loginResponse = await axios.post('http://localhost:5000/api/auth/login', {
            email: 'test@gmail.com',
            password: 'Abc123'
        });
        
        const token = loginResponse.data.data.tokens.accessToken;
        console.log('Login successful, token obtained');
        
        // Test lead details API with the lead ID from logs
        const leadId = '68db681b89800b3261dd926d';
        const leadResponse = await axios.get(`http://localhost:5000/api/leads/${leadId}`, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });
        
        console.log('Lead Details API Response:');
        console.log('Status:', leadResponse.status);
        console.log('Data:', JSON.stringify(leadResponse.data, null, 2));
        
        // Check if all required fields are present
        const lead = leadResponse.data;
        const requiredFields = ['_id', 'name', 'email', 'phone', 'status', 'source', 'assignedTo'];
        const missingFields = requiredFields.filter(field => !lead[field]);
        
        if (missingFields.length > 0) {
            console.log('Missing fields:', missingFields);
        } else {
            console.log('All required fields are present');
        }
        
    } catch (error) {
        console.error('Error testing lead details:', error.message);
        if (error.response) {
            console.error('Response status:', error.response.status);
            console.error('Response data:', error.response.data);
        }
    }
}

testLeadDetails();