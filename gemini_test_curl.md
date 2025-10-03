# 🤖 GEMINI AI DIRECT TESTING - Debug Network Error

## Problem Analysis
Your mobile app is getting "Network Error" when calling Gemini AI. Let's test the API directly to identify the issue.

---

## 1. Basic Gemini AI Connectivity Test
Test if Gemini API is accessible:

```bash
curl "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent" \
  -H "x-goog-api-key: AIzaSyBwwZ_f-HNsXEJW_EnENg5BeAyLC8DWCV0" \
  -H "Content-Type: application/json" \
  -X POST \
  -d '{
    "contents": [
      {
        "parts": [
          {
            "text": "Hello, how are you?"
          }
        ]
      }
    ]
  }'
```

---

## 2. Check API Key Validity
Verify if your API key is valid:

```bash
curl "https://generativelanguage.googleapis.com/v1beta/models" \
  -H "x-goog-api-key: AIzaSyBwwZ_f-HNsXEJW_EnENg5BeAyLC8DWCV0"
```

---

## 3. Test with Your Actual Data Format
Test Gemini AI with your exact data processing prompt:

```bash
curl "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent" \
  -H "x-goog-api-key: AIzaSyBwwZ_f-HNsXEJW_EnENg5BeAyLC8DWCV0" \
  -H "Content-Type: application/json" \
  -X POST \
  -d '{
    "contents": [
      {
        "parts": [
          {
            "text": "You are an expert data processing AI. The data has INCONSISTENT FORMATS - field positions vary per row.\n\nTASK: Intelligently identify and extract lead information from each row, regardless of column position.\n\nFIELD IDENTIFICATION RULES:\n1. **EMAIL**: Contains @ symbol (e.g., user@gmail.com)\n2. **PHONE**: 10+ digit number (e.g., 919711102122, 9126439034)\n3. **NAME**: Person'\''s name (e.g., \"taruna\", \"Sayed Mansoor\", \"Krishna Nakka\")\n4. **DATE**: Date format (e.g., 5/14/2025, 5/9/25)\n5. **SOURCE**: \"ig\", \"fb\", \"Instagram\", \"Facebook\"\n6. **AMOUNT**: Numbers with k/lakh or plain numbers (e.g., \"10k\", \"100000\", \"50000\")\n7. **CITY**: Location names (e.g., \"Delhi\", \"margao\", \"Malabar\")\n8. **PRODUCT**: Trading products (e.g., \"sensex/nifty\", \"stock_future_\", \"bank_nifty_option\")\n9. **INTERESTED**: \"yes\", \"no\", time periods like \"1-2_years\"\n\nRETURN FORMAT - ONLY valid JSON array:\n[\n  {\n    \"name\": \"Person'\''s full name\",\n    \"phone\": \"Phone digits only\",\n    \"email\": \"Email address\",\n    \"amount\": \"Numeric amount (convert k=1000, lakh=100000)\",\n    \"source\": \"Instagram or Facebook\",\n    \"city\": \"City name\",\n    \"state\": \"State name\",\n    \"product\": \"Product interest\",\n    \"interested\": \"Interest level\",\n    \"date\": \"Date\"\n  }\n]\n\nCONVERSION RULES:\n- Source: \"ig\" → \"Instagram\", \"fb\" → \"Facebook\"\n- Amount: \"10k\" → 10000, \"1 lakh\" → 100000, \"yes\" → 1000\n- Phone: Extract only digits, minimum 10 digits\n- Handle missing fields with empty strings\n\nIMPORTANT: Each row has different field positions. Use content patterns to identify fields, NOT column positions.\n\nRAW DATA:\nequity_option_yes_its_nifty_Aman_\ntaruna_goeltanu85@gmail.com_919711102122_sensex/nifty_yes_Delhi_10k_fb\n\nRESPONSE (JSON only):"
          }
        ]
      }
    ]
  }'
```

---

## 4. Test with Smaller Data Sample
Test with minimal data to isolate the issue:

```bash
curl "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent" \
  -H "x-goog-api-key: AIzaSyBwwZ_f-HNsXEJW_EnENg5BeAyLC8DWCV0" \
  -H "Content-Type: application/json" \
  -X POST \
  -d '{
    "contents": [
      {
        "parts": [
          {
            "text": "Extract name, email, phone from this data: taruna_goeltanu85@gmail.com_919711102122_Delhi. Return as JSON: {\"name\": \"\", \"email\": \"\", \"phone\": \"\"}"
          }
        ]
      }
    ]
  }'
```

---

## 5. Test with Increased Timeout
Test with longer timeout (similar to your mobile app):

```bash
curl "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent" \
  -H "x-goog-api-key: AIzaSyBwwZ_f-HNsXEJW_EnENg5BeAyLC8DWCV0" \
  -H "Content-Type: application/json" \
  -X POST \
  --max-time 30 \
  -d '{
    "contents": [
      {
        "parts": [
          {
            "text": "Process this lead data and return JSON: fb_taruna_goeltanu85@gmail.com_919711102122_10k_Delhi"
          }
        ]
      }
    ]
  }'
```

---

## 6. Test Alternative Gemini Model
Try with a different model version:

```bash
curl "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent" \
  -H "x-goog-api-key: AIzaSyBwwZ_f-HNsXEJW_EnENg5BeAyLC8DWCV0" \
  -H "Content-Type: application/json" \
  -X POST \
  -d '{
    "contents": [
      {
        "parts": [
          {
            "text": "Hello, test message"
          }
        ]
      }
    ]
  }'
```

---

## Testing Steps:

### Step 1: Basic Connectivity
1. Run **Test #1** (Basic connectivity)
2. If it fails → Network/Firewall issue
3. If it works → API key or request format issue

### Step 2: API Key Validation  
1. Run **Test #2** (API key check)
2. If it fails → Invalid API key
3. If it works → Request format issue

### Step 3: Data Processing
1. Run **Test #4** (Small data sample)
2. Run **Test #3** (Full data format)
3. Compare results

### Step 4: Model Testing
1. Run **Test #6** (Alternative model)
2. Check if different model works

---

## Expected Results:

### ✅ Success Response:
```json
{
  "candidates": [
    {
      "content": {
        "parts": [
          {
            "text": "Response from Gemini AI"
          }
        ]
      }
    }
  ]
}
```

### ❌ Error Responses:

**Invalid API Key:**
```json
{
  "error": {
    "code": 400,
    "message": "API key not valid"
  }
}
```

**Network Error:**
```
curl: (7) Failed to connect to generativelanguage.googleapis.com
```

**Timeout Error:**
```
curl: (28) Operation timed out
```

---

## Debugging Your Mobile App:

### If cURL tests work but mobile app fails:

1. **Check mobile app network configuration**
2. **Verify axios timeout settings** 
3. **Check if running on physical device vs emulator**
4. **Test with different network (WiFi vs Mobile data)**

### If cURL tests also fail:

1. **Check internet connectivity**
2. **Verify API key permissions**
3. **Check firewall/proxy settings**
4. **Try from different network**

---

## Next Steps:

1. **Run these tests in order**
2. **Share the results** - which ones work/fail
3. **Based on results**, we can identify the exact issue
4. **Fix the mobile app configuration** accordingly

Copy these commands to Postman or run directly in terminal to debug the Gemini AI network error!