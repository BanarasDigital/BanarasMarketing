# cURL Commands for Lead Management API Testing

## 1. Authentication (Login)
First, you need to get an authentication token:

```bash
curl -X POST http://192.168.29.132:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@example.com",
    "password": "your_password"
  }'
```

**Response will contain a token like:**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {...}
}
```

## 2. Create Single Lead (Direct API)
Use the token from login in the Authorization header:

```bash
curl -X POST http://192.168.29.132:5000/api/leads \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN_HERE" \
  -d '{
    "personalInfo": {
      "name": "Test User",
      "email": "test@example.com",
      "phone": "9876543210",
      "city": "Mumbai",
      "state": "Maharashtra"
    },
    "leadSource": "website",
    "segment": "stock_equity",
    "investmentSize": {
      "amount": 50000,
      "currency": "INR",
      "remark": "Interested in equity trading"
    },
    "priority": "medium",
    "status": "new"
  }'
```

## 3. Get All Branches (Required for Import)
```bash
curl -X GET http://192.168.29.132:5000/api/branches \
  -H "Authorization: Bearer YOUR_TOKEN_HERE"
```

## 4. File Upload for Import (Step 1)
```bash
curl -X POST http://192.168.29.132:5000/api/import/upload \
  -H "Authorization: Bearer YOUR_TOKEN_HERE" \
  -F "file=@your_data_file.csv"
```

## 5. Import Execute (Step 2) - After File Upload
```bash
curl -X POST http://192.168.29.132:5000/api/import/execute \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN_HERE" \
  -d '{
    "uploadId": "upload_id_from_step_4",
    "branch": "branch_id_from_step_3",
    "fieldMapping": {
      "name": "name",
      "email": "email", 
      "phone": "phone",
      "city": "city",
      "state": "state",
      "leadSource": "source",
      "segment": "product",
      "investmentAmount": "amount",
      "date": "date"
    },
    "validRecords": [
      {
        "rowIndex": 0,
        "data": {
          "personalInfo": {
            "name": "Bhairavnath Rodge",
            "email": "rodge65@rediffmail.com",
            "phone": "919711102122",
            "city": "Mumbai",
            "state": "Maharashtra"
          },
          "leadSource": "facebook",
          "segment": "stock_equity",
          "investmentSize": {
            "amount": 50000,
            "currency": "INR"
          },
          "date": "2025-09-27"
        },
        "originalData": {
          "name": "Bhairavnath Rodge",
          "email": "rodge65@rediffmail.com", 
          "phone": "919711102122",
          "source": "Facebook",
          "amount": "50000"
        }
      }
    ]
  }'
```

## 6. Direct Lead Creation with Your Data Format
For testing with your specific data format:

```bash
curl -X POST http://192.168.29.132:5000/api/leads \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN_HERE" \
  -d '{
    "personalInfo": {
      "name": "Sayed Mansoor",
      "email": "sm007dxb@gmail.com",
      "phone": "919579906985",
      "city": "margao",
      "state": "Goa"
    },
    "leadSource": "facebook",
    "segment": "stock_future",
    "investmentSize": {
      "amount": 1000,
      "currency": "INR",
      "remark": "Interested in Nifty/Stock options"
    },
    "priority": "medium",
    "status": "new",
    "date": "2025-09-27"
  }'
```

## 7. Bulk Lead Creation (Multiple Records)
```bash
curl -X POST http://192.168.29.132:5000/api/leads/bulk \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN_HERE" \
  -d '{
    "leads": [
      {
        "personalInfo": {
          "name": "Bhairavnath Rodge",
          "email": "rodge65@rediffmail.com",
          "phone": "919711102122",
          "city": "Mumbai"
        },
        "leadSource": "facebook",
        "segment": "stock_equity",
        "investmentSize": {"amount": 50000, "currency": "INR"}
      },
      {
        "personalInfo": {
          "name": "Sumit Madan", 
          "email": "sumit143@gmail.com",
          "phone": "919876543210",
          "city": "Delhi"
        },
        "leadSource": "facebook",
        "segment": "bank_nifty_option",
        "investmentSize": {"amount": 40000, "currency": "INR"}
      }
    ]
  }'
```

## Testing Steps:

1. **First run command #1** to get authentication token
2. **Copy the token** from response
3. **Replace "YOUR_TOKEN_HERE"** in other commands with actual token
4. **Run command #3** to get available branches
5. **Use command #6** to test single lead creation with your data
6. **Use command #7** for bulk testing

## Notes:
- Replace `192.168.29.132:5000` with your actual backend server URL
- Update email/password in login command with actual credentials
- All amounts should be in numbers (not strings)
- leadSource options: 'fb', 'ig', 'google', 'website', 'referral', 'cold_call', 'linkedin', 'twitter', 'other'
- segment options: 'bank_nifty_option', 'stock_future', 'stock_equity', 'commodity', 'forex', 'crypto', 'mutual_funds', 'other'