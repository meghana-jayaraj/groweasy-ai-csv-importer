import { GoogleGenAI } from "@google/genai";
import { CrmRecord, RawRecord, SkippedRecord } from "../types/crm";
import { normaliseRecord } from "./normalizer";

export const BATCH_SIZE = 10; // exported so import route can reference it
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;
const GEMINI_MODEL = "gemini-2.5-flash";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface BatchFailure {
  batchIndex: number;
  batchNumber: number;
  recordCount: number;
  error: string;
}

export interface AiExtractionResult {
  records: CrmRecord[];
  skippedRecords: SkippedRecord[];
  batchFailures: BatchFailure[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not set in environment variables. Set it in backend/.env"
    );
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Extracts the first valid JSON object/array from an arbitrary text string.
 * Handles:
 *  - Clean JSON (passthrough)
 *  - Markdown code fences: ```json ... ``` or ``` ... ```
 *  - Leading/trailing explanation text from the model
 */
export function extractJsonFromText(text: string): string {
  const trimmed = text.trim();

  // 1. Strip markdown code fences first
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```\s*$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }

  // 2. Find first { and last } to isolate the JSON object
  const objStart = trimmed.indexOf("{");
  const objEnd = trimmed.lastIndexOf("}");
  if (objStart !== -1 && objEnd !== -1 && objEnd > objStart) {
    return trimmed.slice(objStart, objEnd + 1);
  }

  // 3. Return as-is; let JSON.parse throw a descriptive error
  return trimmed;
}

/**
 * Validates the parsed AI response has the expected shape.
 */
function validateAiResponse(parsed: unknown): parsed is {
  extracted: Partial<CrmRecord>[];
  skipped: Array<{ row: number; reason: string }>;
} {
  if (typeof parsed !== "object" || parsed === null) return false;
  const obj = parsed as Record<string, unknown>;
  return Array.isArray(obj.extracted) && Array.isArray(obj.skipped);
}

// ─── Prompt Builder ──────────────────────────────────────────────────────────

function buildPrompt(headers: string[], batch: RawRecord[]): string {
  const recordsJson = JSON.stringify(batch, null, 2);

  return `You are a precise CRM data extraction AI for GrowEasy CRM.
Your job: map raw CSV records (ANY column names) to the strict GrowEasy CRM schema below.

══════════════════════════════════════════════════════════
OUTPUT SCHEMA — ALL 15 FIELDS REQUIRED (use "" for unknown, NEVER null/undefined)
══════════════════════════════════════════════════════════

| Field                          | Rule |
|--------------------------------|------|
| created_at                     | Date string — MUST be JS new Date() parseable. Prefer "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM:SSZ". If date looks like DD/MM/YYYY convert it. Leave "" if no date. |
| name                           | Full name of the lead |
| email                          | PRIMARY email only (first one if multiple). Must contain "@". "" if none. |
| country_code                   | MUST start with "+". E.g. "+91", "+1". Infer from phone or country. "" if unknown. |
| mobile_without_country_code    | DIGITS ONLY. Strip spaces, dashes, parentheses, country prefix. 10 digits for India. "" if none. |
| company                        | Company/organisation name. "" if none. |
| city                           | City only (not state). |
| state                          | State/province only (not city). |
| country                        | Country name. |
| lead_owner                     | Email/name of the sales rep/owner if clearly present in the data. "" otherwise. |
| crm_status                     | EXACTLY one of: GOOD_LEAD_FOLLOW_UP, DID_NOT_CONNECT, BAD_LEAD, SALE_DONE |
| crm_note                       | Free text. Combine: remarks + comments + notes + extra phones + extra emails + follow-up info. Separate items with " | ". |
| data_source                    | EXACTLY one of: leads_on_demand, meridian_tower, eden_park, varah_swamy, sarjapur_plots — OR "" if none matches. |
| possession_time                | Possession/handover time if mentioned (e.g. "Q3 2026", "Dec 2026", "March 2027"). "" if not mentioned. |
| description                    | Any remaining useful info that doesn't fit above fields. "" if none. |

══════════════════════════════════════════════════════════
COLUMN MAPPING RULES
══════════════════════════════════════════════════════════

NAME: "Full Name", "Customer", "Contact Name", "Name", "Client", "lead", "client" → name
EMAIL: "Contact Email", "Email Address", "Email ID", "Email", "mail_1", "mail_2" → email field (if 2+ emails: first to email, rest append to crm_note as "Extra email: X")
PHONE: "Phone Number", "Mobile", "Phone", "Tel", "Number", "contact_1", "contact_2", "primary_phone" → mobile_without_country_code
ALT PHONE: "Alt Mobile", "Alt Phone", "Second Phone", "alternate_phone", "contact_2" → append to crm_note as "Alt: <number>"
COMPANY: "Organization", "Company Name", "Company", "Org", "Organisation" → company
CITY+STATE: "Location", "city_state", "Region" → split intelligently; if unsplittable put full string in description
REMARKS/NOTES: "Remarks", "Comments", "Notes", "Follow Up", "follow_up_notes", "Extra Info", "comments" → crm_note
LEAD QUALITY: "Lead Quality", "Status", "Lead Status", "lead_stage" → crm_status (see mapping)
DATE: "Date Submitted", "Submission Date", "Created At", "created_on", "Added Date", "timestamp" → created_at
SOURCE: "Property Interest", "Interested Project", "project_interest", "source_channel", "lead_source" → check data_source keywords; also add to description
OWNER: "Sales Owner", "Owner Mail", "sales_rep", "owner" → lead_owner
POSSESSION: "Possession Time", "Handover", "possession_time" → possession_time

══════════════════════════════════════════════════════════
crm_status MAPPING
══════════════════════════════════════════════════════════

CRITICAL RULE: Evaluate crm_status in THIS ORDER (stops at first match):
1. SALE_DONE first — if any "sale", "deal closed", "converted", "payment" language present
2. BAD_LEAD second — if "not interested", "bad", "junk", "invalid", "bad prospect", "wrong number", "disconnected", "bad number" present
   - "Bad prospect not interested" → BAD_LEAD
   - "Not interested" → BAD_LEAD (DO NOT confuse with "Interested")
3. DID_NOT_CONNECT — if "busy", "no answer", "not reachable", "not connected", "cold", "disconnected line"
4. GOOD_LEAD_FOLLOW_UP — if "hot", "warm", "interested" (without "not"), "follow up", "good lead", "high quality"
5. blank or unclear → DID_NOT_CONNECT

→ GOOD_LEAD_FOLLOW_UP:  "Hot Lead", "Hot", "Interested" (alone, NOT "not interested"), "Good", "High Quality", "Follow Up Required", "Warm", "GOOD", "Follow Up", "Good Lead"
→ DID_NOT_CONNECT:      "Not Connected", "No Answer", "Busy", "Not Reachable", "Cold", "New", "No Response"
→ BAD_LEAD:             "Not Interested", "Bad", "Invalid", "Junk", "Bad prospect", "Lost", "Bad number", "Wrong number", "Bad prospect not interested", "Disconnected line"
→ SALE_DONE:            "Sale Completed", "Deal Closed", "Converted", "Sold", "Deal Done", "Payment Received"
→ blank / unclear:      DID_NOT_CONNECT

══════════════════════════════════════════════════════════
data_source KEYWORD MATCHING (search ALL field values)
══════════════════════════════════════════════════════════

Search across ALL column values (especially notes, property interest, comments):
- "meridian tower" → meridian_tower
- "eden park"      → eden_park
- "varah swamy" / "varah_swamy" → varah_swamy
- "sarjapur" / "sarjapur plots" → sarjapur_plots
- "leads on demand" → leads_on_demand
- No confident match → ""

══════════════════════════════════════════════════════════
PHONE RULES (CRITICAL)
══════════════════════════════════════════════════════════

1. Strip ALL non-digit characters from mobile (dashes, spaces, parentheses, dots)
2. Country code stripping:
   - +91XXXXXXXXXX or 0091XXXXXXXXXX → mobile = last 10 digits, country_code = "+91"
   - 91XXXXXXXXXX (12 digits starting with 91) → mobile = last 10 digits, country_code = "+91"
   - +1XXXXXXXXXX → mobile = last 10 digits, country_code = "+1"
3. country_code MUST start with "+" (e.g. "+91" not "91")
4. Multiple phones in one field: FIRST → mobile; REMAINING → crm_note as "Alt: <number>"

══════════════════════════════════════════════════════════
EMAIL RULES
══════════════════════════════════════════════════════════

1. If multiple emails present (any field): FIRST valid email → email field
2. All additional emails → crm_note as "Extra email: <addr>"
3. email must contain "@" — if not found, use ""

══════════════════════════════════════════════════════════
crm_note RULES
══════════════════════════════════════════════════════════

Combine ALL of the following into crm_note (separate with " | "):
- remarks / comments / notes / follow-up text
- extra phone numbers (format: "Alt: <number>")
- extra email addresses (format: "Extra email: <email>")
- any useful info not fitting other fields
Do NOT leave crm_note empty if there is any useful text in the record.

══════════════════════════════════════════════════════════
SKIP RULES
══════════════════════════════════════════════════════════

Skip a record (put in "skipped") ONLY IF it has:
  - NO valid email (no "@" present) AND
  - NO valid phone number (no sequence of 7+ digits)
  - OR it is a completely blank/empty row

Every NON-skipped record MUST go into "extracted".
Row indices are 0-based relative to THIS batch.

══════════════════════════════════════════════════════════
INPUT
══════════════════════════════════════════════════════════

Headers: ${headers.join(", ")}

Records (${batch.length} total):
${recordsJson}

══════════════════════════════════════════════════════════
REQUIRED OUTPUT FORMAT — ONLY valid JSON, NO markdown, NO explanation
══════════════════════════════════════════════════════════

{
  "extracted": [
    {
      "created_at": "",
      "name": "",
      "email": "",
      "country_code": "",
      "mobile_without_country_code": "",
      "company": "",
      "city": "",
      "state": "",
      "country": "",
      "lead_owner": "",
      "crm_status": "DID_NOT_CONNECT",
      "crm_note": "",
      "data_source": "",
      "possession_time": "",
      "description": ""
    }
  ],
  "skipped": [
    { "row": 0, "reason": "No email or mobile number found" }
  ]
}

Every input record MUST appear in EITHER "extracted" OR "skipped". Return ONLY the JSON object.`;
}

// ─── Batch Processing ────────────────────────────────────────────────────────

async function processBatchWithRetry(
  client: GoogleGenAI,
  headers: string[],
  batch: RawRecord[],
  batchIndex: number,
  onProgress?: (msg: string) => void
): Promise<{ extracted: CrmRecord[]; skipped: SkippedRecord[] } | null> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      onProgress?.(
        `Batch ${batchIndex + 1}: Attempt ${attempt}/${MAX_RETRIES}...`
      );

      const prompt = buildPrompt(headers, batch);

      const response = await client.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      });

      const rawText = response.text;
      if (rawText === undefined || rawText === null) {
        throw new Error(
          "Gemini returned an undefined/null response.text — possible safety block or empty candidate"
        );
      }
      const responseText = rawText.trim();
      if (responseText === "") {
        throw new Error("Gemini returned an empty response string");
      }

      console.log(
        `[Batch ${batchIndex + 1}] Response preview (first 400 chars): ${responseText.slice(0, 400)}`
      );

      // Extract JSON (handles markdown fences & surrounding prose)
      const jsonText = extractJsonFromText(responseText);

      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonText);
      } catch (parseErr) {
        throw new Error(
          `JSON.parse failed. Extracted text: "${jsonText.slice(0, 400)}". ` +
          `Parse error: ${(parseErr as Error).message}`
        );
      }

      if (!validateAiResponse(parsed)) {
        throw new Error(
          `AI response missing 'extracted' or 'skipped' arrays. Got keys: ${Object.keys(parsed as object).join(", ")}`
        );
      }

      // ── Post-processing: apply full normalisation pipeline ────────────────
      const extracted: CrmRecord[] = [];
      const skipped: SkippedRecord[] = [
        // AI-declared skips
        ...(parsed.skipped || []).map(
          (s: { row: number; reason: string }): SkippedRecord => ({
            row: s.row,
            reason: s.reason || "Skipped by AI (no email or phone)",
            data: batch[s.row] ?? {},
          })
        ),
      ];

      // Track which rows AI already skipped (by index)
      const aiSkippedRows = new Set((parsed.skipped || []).map((s: { row: number }) => s.row));

      (parsed.extracted || []).forEach((rec: Partial<CrmRecord>, idx: number) => {
        const { record, skipReason } = normaliseRecord(rec);

        if (record === null) {
          // Post-processing determined this record should be skipped
          // Only add if AI hadn't already skipped it
          if (!aiSkippedRows.has(idx)) {
            skipped.push({
              row: idx,
              reason: skipReason || "Missing both email and mobile after normalisation",
              data: batch[idx] ?? {},
            });
          }
        } else {
          extracted.push(record);
        }
      });

      onProgress?.(
        `Batch ${batchIndex + 1}: Done — ${extracted.length} extracted, ${skipped.length} skipped`
      );

      return { extracted, skipped };
    } catch (error) {
      lastError = error as Error;
      console.error(
        `[Batch ${batchIndex + 1}] Attempt ${attempt}/${MAX_RETRIES} failed: ${lastError.message}`
      );

      if (attempt < MAX_RETRIES) {
        const delay = RETRY_DELAY_MS * attempt;
        onProgress?.(`Retrying batch ${batchIndex + 1} in ${delay / 1000}s...`);
        await sleep(delay);
      }
    }
  }

  console.error(
    `[Batch ${batchIndex + 1}] All ${MAX_RETRIES} retries exhausted. Last error: ${lastError?.message}`
  );
  return null;
}

// ─── Main Export ─────────────────────────────────────────────────────────────

/**
 * Processes all records in batches using Gemini AI.
 *
 * Guarantees:
 * - `records`        = successfully extracted + normalised CRM records
 * - `skippedRecords` = rows skipped (no email + no phone, by AI or post-processing)
 * - `batchFailures`  = batches that failed due to AI/API errors (NOT data skips)
 */
export async function extractCrmFields(
  headers: string[],
  records: RawRecord[],
  onProgress?: (update: {
    batchNumber: number;
    totalBatches: number;
    processedRecords: number;
    totalRecords: number;
    message: string;
  }) => void
): Promise<AiExtractionResult> {
  const client = getClient();
  const allExtracted: CrmRecord[] = [];
  const allSkipped: SkippedRecord[] = [];
  const batchFailures: BatchFailure[] = [];

  const batches: RawRecord[][] = [];
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    batches.push(records.slice(i, i + BATCH_SIZE));
  }

  console.log(
    `[AI Extractor] Processing ${records.length} records in ${batches.length} batch(es) using ${GEMINI_MODEL}`
  );

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];

    onProgress?.({
      batchNumber: i + 1,
      totalBatches: batches.length,
      processedRecords: i * BATCH_SIZE,
      totalRecords: records.length,
      message: `Processing batch ${i + 1} of ${batches.length}...`,
    });

    const batchResult = await processBatchWithRetry(
      client,
      headers,
      batch,
      i,
      (msg) => console.log(`  ↳ ${msg}`)
    );

    if (batchResult === null) {
      batchFailures.push({
        batchIndex: i,
        batchNumber: i + 1,
        recordCount: batch.length,
        error: `AI model (${GEMINI_MODEL}) failed after ${MAX_RETRIES} retries`,
      });
    } else {
      allExtracted.push(...batchResult.extracted);

      // Offset skipped row indices to absolute positions in the full record set
      allSkipped.push(
        ...batchResult.skipped.map((s) => ({
          ...s,
          row: s.row + i * BATCH_SIZE,
        }))
      );
    }
  }

  const finalMsg =
    batchFailures.length > 0
      ? `Completed with ${batchFailures.length} batch failure(s). ${allExtracted.length} records imported.`
      : `AI extraction complete! ${allExtracted.length} records imported, ${allSkipped.length} skipped.`;

  onProgress?.({
    batchNumber: batches.length,
    totalBatches: batches.length,
    processedRecords: records.length,
    totalRecords: records.length,
    message: finalMsg,
  });

  console.log(`[AI Extractor] ${finalMsg}`);

  return {
    records: allExtracted,
    skippedRecords: allSkipped,
    batchFailures,
  };
}
