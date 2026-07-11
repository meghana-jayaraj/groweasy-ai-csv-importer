# 🌱 GrowEasy AI-Powered CSV Importer

An intelligent CSV importer that uses **Google Gemini AI** to automatically extract and map CRM lead fields from **any CSV format** — Facebook Ads exports, Google Ads, real estate sheets, custom spreadsheets, and more.
After import, view and manage all imported leads on the dedicated **Manage Leads** screen.

> Built for the **GrowEasy Software Developer Assignment**

---    

## ✨ Features

| Feature | Status |
|---|---|
| Drag & Drop CSV upload | ✅ |
| Auto-delimiter detection (`,` `;` `\t` `|`) | ✅ |
| CSV preview table (sticky headers, scroll) | ✅ |
| AI field mapping with Gemini 2.5 Flash | ✅ |
| Batch processing (10 records / batch) | ✅ |
| Retry mechanism for failed batches (3×) | ✅ |
| Progress indicators during AI processing | ✅ |
| Stats: imported / skipped / success rate | ✅ |
| All / Imported / Skipped tab filter | ✅ |
| Download results as JSON or CSV | ✅ |
| **Manage Leads page** with search & filter | ✅ |
| Lead stats: Total / Hot / Closed / Rate | ✅ |
| Quality scoring & CRM status badges | ✅ |
| Light CRM dashboard UI (sidebar + topbar) | ✅ |
| Responsive design | ✅ |
| TypeScript throughout | ✅ |
| Unit tests (CSV parser) | ✅ |
| Docker & Docker Compose | ✅ |

---

## 🏗️ Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 14, TypeScript, Vanilla CSS |
| **Backend** | Node.js, Express, TypeScript |
| **AI** | Google Gemini 2.5 Flash |
| **CSV Parsing** | csv-parse |
| **File Upload** | Multer |
| **Persistence** | localStorage (client-side leads cache) |
| **Deployment** | Vercel (frontend) + Render (backend) |

---

## 📁 Project Structure

```
groweasy-csv-importer/
├── frontend/                  ← Next.js App
│   ├── app/
│   │   ├── page.tsx           ← CSV Importer page (upload → preview → results)
│   │   ├── manage-leads/
│   │   │   └── page.tsx       ← Manage Leads page
│   │   ├── layout.tsx         ← Root layout (dashboard shell)
│   │   └── globals.css        ← Design system CSS (light CRM theme)
│   ├── components/
│   │   ├── Sidebar.tsx        ← Left nav sidebar
│   │   ├── Topbar.tsx         ← Top header bar
│   │   ├── UploadZone.tsx     ← Drag & Drop upload
│   │   ├── PreviewTable.tsx   ← CSV preview table
│   │   ├── ResultTable.tsx    ← AI result table + stats + persistence
│   │   └── ProgressBar.tsx    ← Loading progress
│   ├── types/
│   │   └── crm.ts             ← TypeScript types
│   └── .env.example
│
├── backend/                   ← Express API
│   ├── src/
│   │   ├── index.ts           ← Server entry point
│   │   ├── routes/
│   │   │   └── import.ts      ← /api/import + /api/preview
│   │   ├── services/
│   │   │   ├── csvParser.ts   ← CSV parsing + delimiter detection
│   │   │   ├── aiExtractor.ts ← Gemini AI extraction + retry logic
│   │   │   └── normalizer.ts  ← Post-AI normalisation + field enforcement
│   │   └── types/
│   │       └── crm.ts         ← CRM TypeScript types
│   ├── tests/
│   │   └── csvParser.test.ts  ← Unit tests
│   └── .env.example
│
├── sample-csvs/               ← Sample CSV files for testing (7 formats)
│   ├── sample_standard.csv          ← Native CRM schema format
│   ├── sample_facebook_leads.csv    ← Facebook Ads export format
│   ├── sample_realestate.csv        ← Real estate CRM format
│   ├── sample_google_ads.csv        ← Google/Instagram Ads export
│   ├── sample_sales_report.csv      ← Internal sales team CSV
│   ├── sample_marketing_agency.csv  ← Marketing agency format (dual email/phone)
│   └── sample_manual_spreadsheet.csv ← Human-typed spreadsheet
│
└── docker-compose.yml
```

---

## 🚀 Quick Start (Local Development)

### Prerequisites
- Node.js 18+ installed
- A Google Gemini API key (free at [aistudio.google.com](https://aistudio.google.com))

### 1. Clone the Repository
```bash
git clone https://github.com/meghana-jayaraj/groweasy-ai-csv-importer.git
cd groweasy-csv-importer
```

### 2. Setup Backend
```bash
cd backend
npm install
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY
npm run dev
```

Backend runs on: `http://localhost:5000`

### 3. Setup Frontend
```bash
cd frontend
npm install
cp .env.example .env.local
# NEXT_PUBLIC_BACKEND_URL=http://localhost:5000
npm run dev
```

Frontend runs on: `http://localhost:3000`

---

## 🖥️ App Screens

### Screen 1 — AI CSV Importer (`/`)
1. **Upload** — Drag & drop or browse for a CSV file (any format)
2. **Preview** — Review parsed rows before sending to AI
3. **AI Import** — Gemini AI maps CSV columns → CRM fields, results shown in an Import Summary table
4. **Export** — Download results as JSON or CSV

### Screen 2 — Manage Leads (`/manage-leads`)
- After a successful import, leads are automatically persisted in `localStorage`
- Open `/manage-leads` to view all imported leads with:
  - **Stats cards**: Total Leads, Hot Leads, Deals Closed, Conversion Rate
  - **Search**: filter by name, email, phone, or company
  - **Status filter**: All / Good Lead / Not Dialed / Sale Done / Bad Lead
  - **Quality badges**: auto-scored 1–10 based on CRM status
  - **Actions**: View, Assign, Call buttons per lead
  - **Load more**: paginated display

---

## 🐳 Docker Setup

```bash
echo "GEMINI_API_KEY=your_key_here" > .env
docker-compose up --build
# App available at http://localhost:3000
```

---

## Supported CSV Formats

The importer has been tested with:

- Facebook Lead Exports
- Google Ads Exports
- Real Estate CRM Exports
- Sales Reports
- Marketing Agency CSVs
- Manually Created Spreadsheets
- Standard CRM CSV Format

---

## 🧪 Running Tests

```bash
cd backend
npm test
```

---

## 📡 API Reference

### `POST /api/preview`
Parse CSV and return preview data (no AI).

**Request:** `multipart/form-data` with `file` field (CSV)

**Response:**
```json
{
  "success": true,
  "headers": ["Full Name", "Email", "Phone"],
  "records": [...],
  "totalRows": 100
}
```

### `POST /api/import`
Parse CSV and extract CRM fields using Gemini AI.

**Request:** `multipart/form-data` with `file` field (CSV)

**Response:**
```json
{
  "success": true,
  "summary": { "totalRows": 6, "imported": 5, "skipped": 1, "failedBatches": 0 },
  "parsedRecords": [
    {
      "created_at": "2026-05-13T14:20:48Z",
      "name": "John Doe",
      "email": "john.doe@example.com",
      "country_code": "+91",
      "mobile_without_country_code": "9876543210",
      "company": "GrowEasy",
      "city": "Mumbai",
      "state": "Maharashtra",
      "country": "India",
      "lead_owner": "",
      "crm_status": "GOOD_LEAD_FOLLOW_UP",
      "crm_note": "",
      "data_source": "",
      "possession_time": "",
      "description": ""
    }
  ],
  "skippedRecords": [...]
}
```

### `GET /api/health`
Health check endpoint.

---

## 🎯 How AI Extraction Works

1. CSV is parsed into raw records (any column names)
2. Records are split into **batches of 10**
3. Each batch is sent to **Gemini 2.5 Flash** with a detailed prompt
4. The prompt instructs Gemini to:
   - Intelligently map ANY column name to CRM fields
   - Apply strict validation rules (allowed status values, etc.)
   - Skip records without email OR mobile
   - Extract extra contacts into `crm_note`
5. Failed batches are **retried up to 3 times** with exponential backoff
6. Results are returned as structured JSON
7. Successfully imported records are persisted in `localStorage` for the Manage Leads page

---

## 📋 CRM Fields Extracted

| Field | Description |
|---|---|
| `created_at` | Lead creation date |
| `name` | Lead full name |
| `email` | Primary email |
| `country_code` | Country calling code (+91, +1) |
| `mobile_without_country_code` | Mobile number |
| `company` | Company name |
| `city` | City |
| `state` | State/Province |
| `country` | Country |
| `lead_owner` | Lead owner email/name |
| `crm_status` | GOOD_LEAD_FOLLOW_UP / DID_NOT_CONNECT / BAD_LEAD / SALE_DONE |
| `crm_note` | Notes, extra contacts, remarks |
| `data_source` | leads_on_demand / meridian_tower / eden_park / varah_swamy / sarjapur_plots |
| `possession_time` | Property possession time |
| `description` | Additional description |

---

## 🌍 Deployment

### Frontend → Vercel
```bash
cd frontend
npx vercel --prod
```
Set environment variable: `NEXT_PUBLIC_BACKEND_URL=https://your-backend.onrender.com`

### Backend → Render
1. Create a new **Web Service** on [render.com](https://render.com)
2. Connect your GitHub repo, select `backend/` as root
3. Build command: `npm install && npm run build`
4. Start command: `node dist/index.js`
5. Add environment variable: `GEMINI_API_KEY=your_key`

---
## Notes

For this assignment, the application is intentionally implemented as a stateless system.

Imported leads are persisted client-side using localStorage and displayed in the Manage Leads screen.

This keeps the solution lightweight while satisfying the assignment requirements.

In a production environment, this can be replaced with a database such as PostgreSQL, MySQL or MongoDB without changing the AI extraction pipeline.

---
## 🌐 Live Demo

Frontend:
https://groweasy-ai-csv-importer-zeta.vercel.app

Backend:
https://groweasy-csv-importer-api-4yl2.onrender.com

Health Check:
https://groweasy-csv-importer-api-4yl2.onrender.com/api/health

---

## 👨‍💻 Position Applied For

Software Developer (Full-Time)

---

*Built with ❤️ for GrowEasy*
