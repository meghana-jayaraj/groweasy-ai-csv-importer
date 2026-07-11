// Run from: d:\Assignment\backend
// Run with: node src/test_integration.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { GoogleGenAI } = require('@google/genai');

async function main() {
  const key = process.env.GEMINI_API_KEY;
  console.log('API Key present:', !!key);
  console.log('API Key prefix:', key ? key.slice(0, 10) + '...' : 'MISSING');

  const ai = new GoogleGenAI({ apiKey: key });

  // ── Test 1: JSON mime mode ──
  console.log('\n--- Test 1: responseMimeType application/json ---');
  try {
    const r1 = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: 'Return exactly this JSON with no changes: {"extracted":[],"skipped":[]}',
      config: { temperature: 0.0, responseMimeType: 'application/json' },
    });
    console.log('response.text:', r1.text);
    JSON.parse(r1.text);
    console.log('PARSE: OK');
  } catch (e) {
    console.error('FAILED:', e.message);
  }

  // ── Test 2: Real CSV batch extraction ──
  console.log('\n--- Test 2: Real CSV batch (facebook leads sample) ---');
  const batch = [
    { "Full Name": "Arun Kumar", "Contact Email": "arun.kumar@techcorp.in", "Phone Number": "+91-9988776655", "Organization": "TechCorp India", "Location": "Hyderabad Telangana India", "Remarks": "Very interested in meridian tower project", "Lead Quality": "Hot Lead", "Date Submitted": "13/05/2026" },
    { "Full Name": "Meena Sharma", "Contact Email": "meena.sharma@startup.io", "Phone Number": "9977665544", "Organization": "Startup Ventures", "Location": "Chennai Tamil Nadu India", "Remarks": "Needs follow up next week", "Lead Quality": "", "Date Submitted": "14/05/2026" },
    { "Full Name": "Ravi Gupta", "Contact Email": "", "Phone Number": "9866554433", "Organization": "RealEstate Pro", "Location": "Noida UP India", "Remarks": "No email provided but very interested", "Lead Quality": "", "Date Submitted": "15/05/2026" },
    { "Full Name": "", "Contact Email": "", "Phone Number": "", "Organization": "", "Location": "", "Remarks": "", "Lead Quality": "", "Date Submitted": "" },
    { "Full Name": "Deepika Nair", "Contact Email": "deepika@example.com", "Phone Number": "8855443322", "Organization": "Finance Corp", "Location": "Kochi Kerala India", "Remarks": "Interested in eden park project", "Lead Quality": "Sale Completed", "Date Submitted": "16/05/2026" },
    { "Full Name": "Suresh Reddy", "Contact Email": "suresh.reddy@gmail.com", "Phone Number": "9944332211", "Organization": "", "Location": "Bangalore Karnataka", "Remarks": "Bad prospect not interested", "Lead Quality": "", "Date Submitted": "17/05/2026" },
  ];

  const prompt = `You are a precise CRM data extraction AI. Map raw CSV data to GrowEasy CRM format.

Output JSON with this EXACT structure (no markdown, no fences):
{"extracted":[{"created_at":"","name":"","email":"","country_code":"","mobile_without_country_code":"","company":"","city":"","state":"","country":"","lead_owner":"","crm_status":"DID_NOT_CONNECT","crm_note":"","data_source":"","possession_time":"","description":""}],"skipped":[{"row":0,"reason":""}]}

Rules:
- crm_status: GOOD_LEAD_FOLLOW_UP | DID_NOT_CONNECT | BAD_LEAD | SALE_DONE only
- data_source: leads_on_demand | meridian_tower | eden_park | varah_swamy | sarjapur_plots | ""
- Skip ONLY if BOTH email AND phone are missing
- mobile: digits only, no country code prefix
- "Hot Lead","Interested" => GOOD_LEAD_FOLLOW_UP; "Sale Completed" => SALE_DONE; "Not Interested","Bad" => BAD_LEAD; default => DID_NOT_CONNECT
- "meridian tower" in any field => data_source = meridian_tower; "eden park" => eden_park

Headers: Full Name, Contact Email, Phone Number, Organization, Location, Remarks, Lead Quality, Date Submitted
Records (6):
${JSON.stringify(batch, null, 2)}

Return ONLY valid JSON.`;

  try {
    const r2 = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: { temperature: 0.1, responseMimeType: 'application/json' },
    });
    const text = r2.text;
    console.log('Raw response (first 500 chars):', text ? text.slice(0, 500) : 'EMPTY');
    const parsed = JSON.parse(text);
    console.log('\nextracted count:', parsed.extracted?.length);
    console.log('skipped count:', parsed.skipped?.length);
    parsed.extracted?.forEach((rec, i) => {
      console.log(`  [${i}] ${rec.name} | ${rec.email} | ${rec.mobile_without_country_code} | ${rec.crm_status} | src=${rec.data_source}`);
    });
    parsed.skipped?.forEach((s) => {
      console.log(`  SKIPPED row=${s.row}: ${s.reason}`);
    });
    console.log('BATCH TEST: OK');
  } catch (e) {
    console.error('BATCH TEST FAILED:', e.message);
  }
}

main().catch(console.error);
