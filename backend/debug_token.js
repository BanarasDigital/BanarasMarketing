const jwt = require('jsonwebtoken');
require('dotenv').config();

const testToken = async () => {
  try {
    // Create a test token
    const payload = { id: '507f1f77bcf86cd799439011', email: 'test@gmail.com' };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7d' });
    
    console.log('Generated token:', token);
    console.log('JWT_SECRET exists:', !!process.env.JWT_SECRET);
    console.log('JWT_SECRET length:', process.env.JWT_SECRET?.length);
    
    // Verify the token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    console.log('Decoded token:', decoded);
    
    // Test with a real login token
    console.log('\n--- Testing with actual login ---');
    const axios = require('axios');
    
    const loginResponse = await axios.post('http://localhost:5000/api/auth/login', {
      email: 'test@gmail.com',
      password: 'Abc123'
    });
    
    if (loginResponse.data.success) {
      console.log('Login response structure:', JSON.stringify(loginResponse.data, null, 2));
      const realToken = loginResponse.data.data.tokens?.accessToken;
      console.log('Real token from login:', realToken);
      
      if (realToken) {
        try {
          const realDecoded = jwt.verify(realToken, process.env.JWT_SECRET);
          console.log('Real token decoded successfully:', realDecoded);
        } catch (verifyError) {
          console.error('Real token verification failed:', verifyError.message);
        }
      } else {
        console.error('No accessToken found in response');
      }
    }
    
  } catch (error) {
    console.error('Token test error:', error.message);
  }
};

testToken();