const axios = require('axios');

async function testLoginAPI() {
    try {
        console.log('Testing login API...');
        
        const response = await axios.post('http://localhost:5000/api/auth/login', {
            email: 'test@gmail.com',
            password: 'Abc123'
        }, {
            headers: {
                'Content-Type': 'application/json'
            }
        });

        console.log('✅ Login successful!');
        console.log('Status:', response.status);
        console.log('Response data:', response.data);
        
        if (response.data.token) {
            console.log('✅ Token received');
        }
        
        if (response.data.user) {
            console.log('✅ User data received');
            console.log('User email:', response.data.user.email);
            console.log('User role:', response.data.user.role);
        }

    } catch (error) {
        console.log('❌ Login failed!');
        console.log('Status:', error.response?.status);
        console.log('Error message:', error.response?.data?.message || error.message);
        console.log('Full error:', error.response?.data);
    }
}

testLoginAPI();