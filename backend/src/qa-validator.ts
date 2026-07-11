/**
 * qa-validator.ts
 *
 * End-to-end QA script that:
 * 1. Parses every sample CSV via the real csvParser
 * 2. Runs every raw record through the real normalizer (simulating what
 *    AI returns + post-processing)
 * 3. Validates each output record against assignment rules
 * 4. Reports PASS / WARN / FAIL per file and per rule
 *
 * We simulate what a "perfect AI" would do for mappings, then let the
 * normalizer post-process it — this tests the normalizer pipeline fully.
 *
 * Run: npx ts-node --project tsconfig.json src/qa-validator.ts
 */

import * as fs from "fs";
import * as path from "path";
import { parseCsv } from "./services/csvParser";
import {
  normaliseRecord,
  normaliseDate,
  normaliseDataSource,
  normaliseCrmStatus,
  parsePhone,
  digitsOnly,
  appendNote,
} from "./services/normalizer";
import { CrmRecord, RawRecord } from "./types/crm";

// ─── Colours ──────────────────────────────────────────────────────────────────

const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
  blue: "\x1b[34m",
};

function pass(msg: string) { console.log(`  ${C.green}✓${C.reset} ${msg}`); }
function warn(msg: string) { console.log(`  ${C.yellow}⚠${C.reset}  ${msg}`); }
function fail(msg: string) { console.log(`  ${C.red}✗${C.reset} ${msg}`); }
function info(msg: string) { console.log(`  ${C.gray}ℹ${C.reset}  ${msg}`); }
function header(msg: string) { console.log(`\n${C.bold}${C.cyan}${msg}${C.reset}`); }
function subheader(msg: string) { console.log(`${C.bold}${C.blue}  ${msg}${C.reset}`); }

// ─── Simulated AI mapping per CSV format ─────────────────────────────────────
// 
// This is the "ideal" mapping layer — what a perfect AI would produce for each
// raw record before the normalizer runs. We map known header names to CRM fields
// and let the normalizer handle all post-processing rules.

type RawToPartialMapper = (raw: RawRecord, idx: number) => Partial<CrmRecord> & { _shouldSkip?: boolean };

function makeMapper(name: string): RawToPartialMapper {
  switch (name) {

    case "sample_standard.csv":
      // Headers are literally CRM field names — trivial mapping
      return (raw) => ({
        created_at:                   raw.created_at || "",
        name:                         raw.name || "",
        email:                        raw.email || "",
        country_code:                 raw.country_code || "",
        mobile_without_country_code:  raw.mobile_without_country_code || "",
        company:                      raw.company || "",
        city:                         raw.city || "",
        state:                        raw.state || "",
        country:                      raw.country || "",
        lead_owner:                   raw.lead_owner || "",
        crm_status:                   raw.crm_status || "",
        crm_note:                     raw.crm_note || "",
        data_source:                  raw.data_source || "",
        possession_time:              raw.possession_time || "",
        description:                  raw.description || "",
      });

    case "sample_facebook_leads.csv":
      return (raw) => {
        const loc = raw.Location || "";
        const parts = loc.split(/\s+/);
        const country = parts.length >= 1 ? parts[parts.length - 1] : "";
        const state = parts.length >= 2 ? parts[parts.length - 2] : "";
        const city = parts.length >= 3 ? parts.slice(0, parts.length - 2).join(" ") : "";

        // Detect data_source from Remarks + Lead Quality
        let ds = "";
        const combined = (raw.Remarks || "") + " " + (raw["Lead Quality"] || "");
        if (/meridian tower/i.test(combined)) ds = "meridian_tower";
        else if (/eden park/i.test(combined)) ds = "eden_park";
        else if (/sarjapur/i.test(combined)) ds = "sarjapur_plots";
        else if (/varah swamy/i.test(combined)) ds = "varah_swamy";
        else if (/leads on demand/i.test(combined)) ds = "leads_on_demand";

        return {
          created_at:                   raw["Date Submitted"] || "",
          name:                         raw["Full Name"] || "",
          email:                        raw["Contact Email"] || "",
          country_code:                 "",
          mobile_without_country_code:  raw["Phone Number"] || "",
          company:                      raw.Organization || "",
          city,
          state,
          country,
          lead_owner:                   "",
          crm_status:                   mapLeadQuality(raw["Lead Quality"] || ""),
          crm_note:                     raw.Remarks || "",
          data_source:                  ds,
          possession_time:              "",
          description:                  "",
        };
      };

    case "sample_realestate.csv":
      return (raw) => {
        let note = raw.Comments || "";
        if (raw["Alt Mobile"]) note = appendNote(note, `Alt: ${raw["Alt Mobile"]}`);
        // Extra email in Comments
        const extraEmailMatch = note.match(/[\w.-]+@[\w.-]+\.[a-z]{2,}/i);
        if (extraEmailMatch) {
          note = appendNote(note.replace(extraEmailMatch[0], "").trim(), `Extra email: ${extraEmailMatch[0]}`);
        }

        let ds = "";
        const combined = (raw["Property Interest"] || "") + " " + (raw.Comments || "");
        if (/meridian tower/i.test(combined)) ds = "meridian_tower";
        else if (/eden park/i.test(combined)) ds = "eden_park";
        else if (/sarjapur/i.test(combined) || /sarjapur plots/i.test(combined)) ds = "sarjapur_plots";
        else if (/varah swamy/i.test(combined)) ds = "varah_swamy";
        else if (/leads on demand/i.test(combined)) ds = "leads_on_demand";

        return {
          created_at:                   raw["Submission Date"] || "",
          name:                         raw.Customer || "",
          email:                        raw["Email Address"] || "",
          country_code:                 "",
          mobile_without_country_code:  raw.Mobile || "",
          company:                      raw["Company Name"] || "",
          city:                         raw.City || "",
          state:                        raw.State || "",
          country:                      raw.Country || "",
          lead_owner:                   raw["Sales Owner"] || "",
          crm_status:                   mapStatusField(raw.Status || ""),
          crm_note:                     note,
          data_source:                  ds,
          possession_time:              raw["Possession Time"] || "",
          description:                  "",
        };
      };

    case "sample_google_ads.csv":
      return (raw) => {
        let ds = "";
        const proj = (raw.project_interest || "").toLowerCase();
        const notes = (raw.notes || "").toLowerCase();
        const allText = proj + " " + notes;
        if (/meridian tower/i.test(allText)) ds = "meridian_tower";
        else if (/eden park/i.test(allText)) ds = "eden_park";
        else if (/sarjapur/i.test(allText)) ds = "sarjapur_plots";
        else if (/varah swamy/i.test(allText)) ds = "varah_swamy";
        else if (/leads on demand/i.test(allText) || /leads_on_demand/i.test(raw.campaign_name || "")) ds = "leads_on_demand";

        // Detect possession from notes
        let possession = "";
        const possMatch = (raw.notes || "").match(/possession\s+(?:by\s+)?([A-Za-z]+\s+\d{4}|\d{4}|Q[1-4]\s*\d{4})/i);
        if (possMatch) possession = possMatch[1];

        // crm_status
        let status = "DID_NOT_CONNECT";
        const noteLower = (raw.notes || "").toLowerCase();
        if (/deal closed|payment done|sale done/i.test(noteLower)) status = "SALE_DONE";
        else if (/bad lead|already purchased/i.test(noteLower)) status = "BAD_LEAD";
        else if (/very interested|hot|called twice/i.test(noteLower)) status = "GOOD_LEAD_FOLLOW_UP";

        let note = raw.notes || "";
        const desc = [raw.campaign_name, raw.ad_group, raw.lead_source]
          .filter(Boolean).join(" | ");

        return {
          created_at:                   raw.timestamp || "",
          name:                         raw.full_name || "",
          email:                        raw.email || "",
          country_code:                 "",
          mobile_without_country_code:  raw.phone || "",
          company:                      "",
          city:                         raw.city || "",
          state:                        "",
          country:                      "",
          lead_owner:                   "",
          crm_status:                   status,
          crm_note:                     note,
          data_source:                  ds,
          possession_time:              possession,
          description:                  desc,
        };
      };

    case "sample_sales_report.csv":
      return (raw) => {
        let note = raw.follow_up_notes || "";
        if (raw.alternate_phone) note = appendNote(note, `Alt: ${raw.alternate_phone}`);

        let ds = "";
        const allText = note + " " + (raw.company || "");
        if (/meridian tower/i.test(allText)) ds = "meridian_tower";
        else if (/eden park/i.test(allText)) ds = "eden_park";
        else if (/sarjapur/i.test(allText)) ds = "sarjapur_plots";
        else if (/varah swamy/i.test(allText)) ds = "varah_swamy";
        else if (/leads on demand/i.test(allText)) ds = "leads_on_demand";

        // Possession from notes
        let possession = "";
        const possMatch = note.match(/[Pp]ossession\s+(?:needed\s+)?(?:by\s+)?([A-Za-z]+\s+\d{4}|\d{4}|Q[1-4]\s*\d{4})/i);
        if (possMatch) possession = possMatch[1];

        // Handover from notes
        if (!possession) {
          const handoverMatch = note.match(/[Hh]andover\s+([A-Za-z]+\s+\d{4})/i);
          if (handoverMatch) possession = handoverMatch[1];
        }

        return {
          created_at:                   raw.created_on || "",
          name:                         raw.lead || "",
          email:                        "",
          country_code:                 "",
          mobile_without_country_code:  raw.primary_phone || "",
          company:                      raw.company || "",
          city:                         "",
          state:                        "",
          country:                      "",
          lead_owner:                   raw.sales_rep || "",
          crm_status:                   mapStatusField(raw.status || ""),
          crm_note:                     note,
          data_source:                  ds,
          possession_time:              possession,
          description:                  raw.region ? `Region: ${raw.region}` : "",
        };
      };

    case "sample_marketing_agency.csv":
      return (raw) => {
        // Multiple emails: mail_1 → primary, mail_2 → extra
        const email1 = (raw.mail_1 || "").trim();
        const email2 = (raw.mail_2 || "").trim();
        let note = raw.comments || "";
        if (email2) note = appendNote(note, `Extra email: ${email2}`);

        // Multiple phones: contact_1 → primary, contact_2 → extra
        const phone1 = raw.contact_1 || "";
        const phone2 = raw.contact_2 || "";
        if (phone2) note = appendNote(note, `Alt: ${phone2}`);

        // City/State from city_state field e.g. "Pune, Maharashtra"
        const cityState = raw.city_state || "";
        const csParts = cityState.split(",").map((s: string) => s.trim());
        const city = csParts[0] || "";
        const state = csParts[1] || "";

        let ds = "";
        const allText = note + " " + (raw.source_channel || "");
        if (/meridian tower/i.test(allText)) ds = "meridian_tower";
        else if (/eden park/i.test(allText)) ds = "eden_park";
        else if (/sarjapur/i.test(allText)) ds = "sarjapur_plots";
        else if (/varah swamy/i.test(allText)) ds = "varah_swamy";
        else if (/leads on demand/i.test(allText)) ds = "leads_on_demand";

        // possession from comments
        let possession = "";
        const possMatch = note.match(/[Pp]ossession\s+(?:by\s+)?([A-Za-z]+\s+\d{4}|\d{4}|Q[1-4]\s*\d{4})/i);
        if (possMatch) possession = possMatch[1];

        return {
          created_at:                   "",
          name:                         raw.client || "",
          email:                        email1 || email2,
          country_code:                 "",
          mobile_without_country_code:  phone1 || phone2,
          company:                      "",
          city,
          state,
          country:                      "",
          lead_owner:                   raw.owner || "",
          crm_status:                   mapLeadStage(raw.lead_stage || ""),
          crm_note:                     note,
          data_source:                  ds,
          possession_time:              possession,
          description:                  raw.source_channel ? `Channel: ${raw.source_channel}` : "",
        };
      };

    case "sample_manual_spreadsheet.csv":
      return (raw) => {
        const proj = raw["Interested Project"] || "";
        const extra = raw["Extra Info"] || "";
        let note = extra;
        let ds = "";
        const allText = proj.toLowerCase() + " " + extra.toLowerCase();
        if (/meridian tower/i.test(allText)) ds = "meridian_tower";
        else if (/eden park/i.test(allText)) ds = "eden_park";
        else if (/sarjapur/i.test(allText)) ds = "sarjapur_plots";
        else if (/varah swamy/i.test(allText)) ds = "varah_swamy";
        else if (/leads on demand/i.test(allText)) ds = "leads_on_demand";

        // possession from extra info
        let possession = "";
        if (/before 2027/i.test(extra)) possession = "Before 2027";
        const possMatch = extra.match(/[Pp]ossession\s+(?:before\s+)?([A-Za-z]+\s+\d{4}|\d{4})/i);
        if (possMatch) possession = possMatch[1];

        // Extract contact number references in Extra Info → crm_note
        const brotherMatch = extra.match(/contact\s+([\d\s]+)/i);
        if (brotherMatch) {
          note = appendNote(note, `Ref contact: ${brotherMatch[1].trim()}`);
        }

        let status = "DID_NOT_CONNECT";
        const extraLower = extra.toLowerCase();
        if (/deal done|signed/i.test(extraLower)) status = "SALE_DONE";
        else if (/not interested/i.test(extraLower)) status = "BAD_LEAD";
        else if (/hot client|very interested/i.test(extraLower)) status = "GOOD_LEAD_FOLLOW_UP";
        else if (/bad number|disconnected/i.test(extraLower)) status = "BAD_LEAD";
        else if (/busy|will call back/i.test(extraLower)) status = "GOOD_LEAD_FOLLOW_UP";
        else if (/wants possession/i.test(extraLower)) status = "GOOD_LEAD_FOLLOW_UP";

        return {
          created_at:                   raw["Added Date"] || "",
          name:                         raw.Name || "",
          email:                        raw["Email ID"] || "",
          country_code:                 "",
          mobile_without_country_code:  raw.Number || "",
          company:                      "",
          city:                         "",
          state:                        "",
          country:                      "",
          lead_owner:                   raw["Owner Mail"] || "",
          crm_status:                   status,
          crm_note:                     note,
          data_source:                  ds,
          possession_time:              possession,
          description:                  raw["Where From"] ? `Source: ${raw["Where From"]}` : "",
        };
      };

    default:
      return (raw) => ({
        name:    Object.values(raw)[0] || "",
        crm_status: "DID_NOT_CONNECT",
        crm_note: "",
      });
  }
}

// ─── Status mappers ───────────────────────────────────────────────────────────

function mapLeadQuality(q: string): string {
  const v = q.trim();
  if (!v) return "DID_NOT_CONNECT";
  // Check SALE first
  if (/sale completed|converted|deal closed|sold/i.test(v)) return "SALE_DONE";
  // Check BAD before GOOD to prevent "not interested" matching "interested"
  if (/not interested|bad prospect|bad lead|invalid|junk|bad number|wrong number/i.test(v)) return "BAD_LEAD";
  // Check DID_NOT_CONNECT
  if (/not connected|no answer|busy|not reachable|cold|no response/i.test(v)) return "DID_NOT_CONNECT";
  // Check GOOD (only now, after negatives are handled)
  if (/\bhot\b|high quality|\bgood\b|(?<!not )interested|follow.?up|warm/i.test(v)) return "GOOD_LEAD_FOLLOW_UP";
  return "DID_NOT_CONNECT";
}

function mapStatusField(s: string): string {
  const v = s.trim();
  if (!v) return "DID_NOT_CONNECT";
  // SALE first
  if (/deal closed|deal done|sale done|converted|payment received|sale completed/i.test(v)) return "SALE_DONE";
  // BAD before GOOD (prevent false positive on "Interested")
  if (/not interested|bad prospect|bad lead|invalid|junk|bad number|wrong number|lost/i.test(v)) return "BAD_LEAD";
  // DID_NOT_CONNECT
  if (/not connected|no answer|busy|not reachable|cold|no response/i.test(v)) return "DID_NOT_CONNECT";
  // GOOD
  if (/\bhot\b|warm|(?<!not )interested|good lead|\bgood\b|follow.?up required/i.test(v)) return "GOOD_LEAD_FOLLOW_UP";
  return "DID_NOT_CONNECT";
}

function mapLeadStage(s: string): string {
  const v = s.trim().toLowerCase();
  if (!v) return "DID_NOT_CONNECT";
  if (/converted/.test(v)) return "SALE_DONE";
  if (/lost|cold/.test(v)) return "BAD_LEAD";
  if (/hot|warm/.test(v)) return "GOOD_LEAD_FOLLOW_UP";
  if (/new/.test(v)) return "DID_NOT_CONNECT";
  return "DID_NOT_CONNECT";
}

// ─── Validation Checks ────────────────────────────────────────────────────────

const ALLOWED_STATUSES = new Set(["GOOD_LEAD_FOLLOW_UP","DID_NOT_CONNECT","BAD_LEAD","SALE_DONE"]);
const ALLOWED_SOURCES  = new Set(["leads_on_demand","meridian_tower","eden_park","varah_swamy","sarjapur_plots",""]);

interface CheckResult { warnings: number; failures: number; }

function validateRecord(r: CrmRecord, idx: number, filename: string): CheckResult {
  const issues = { warnings: 0, failures: 0 };

  // created_at
  if (!r.created_at) {
    warn(`Row ${idx+1}: created_at is empty`);
    issues.warnings++;
  } else {
    const d = new Date(r.created_at);
    if (isNaN(d.getTime())) {
      fail(`Row ${idx+1}: created_at "${r.created_at}" is NOT JS parseable`);
      issues.failures++;
    } else {
      pass(`Row ${idx+1}: created_at OK → ${r.created_at}`);
    }
  }

  // name
  if (!r.name) {
    warn(`Row ${idx+1}: name is empty`);
    issues.warnings++;
  } else {
    pass(`Row ${idx+1}: name = "${r.name}"`);
  }

  // email+phone: at least one required
  const hasEmail  = r.email.includes("@");
  const hasMobile = /\d{7,}/.test(r.mobile_without_country_code);
  if (!hasEmail && !hasMobile) {
    fail(`Row ${idx+1}: WOULD BE SKIPPED — no valid email or phone`);
    issues.failures++;
  } else {
    if (hasEmail) pass(`Row ${idx+1}: email = "${r.email}"`);
    else warn(`Row ${idx+1}: no email (phone only record)`);
    if (hasMobile) pass(`Row ${idx+1}: mobile = "${r.mobile_without_country_code}"`);
    else warn(`Row ${idx+1}: no mobile (email only record)`);
  }

  // country_code
  if (r.country_code && !r.country_code.startsWith("+")) {
    fail(`Row ${idx+1}: country_code "${r.country_code}" does not start with "+"`);
    issues.failures++;
  } else if (r.country_code) {
    pass(`Row ${idx+1}: country_code = "${r.country_code}"`);
  }

  // mobile digits only
  if (r.mobile_without_country_code && /\D/.test(r.mobile_without_country_code)) {
    fail(`Row ${idx+1}: mobile "${r.mobile_without_country_code}" contains non-digit chars`);
    issues.failures++;
  }

  // crm_status
  if (!ALLOWED_STATUSES.has(r.crm_status as string)) {
    fail(`Row ${idx+1}: invalid crm_status "${r.crm_status}"`);
    issues.failures++;
  } else {
    pass(`Row ${idx+1}: crm_status = "${r.crm_status}"`);
  }

  // data_source
  if (!ALLOWED_SOURCES.has(r.data_source as string)) {
    fail(`Row ${idx+1}: invalid data_source "${r.data_source}"`);
    issues.failures++;
  } else {
    if (r.data_source) pass(`Row ${idx+1}: data_source = "${r.data_source}"`);
  }

  // crm_note newline safety
  if (r.crm_note && (r.crm_note.includes("\n") || r.crm_note.includes("\r"))) {
    fail(`Row ${idx+1}: crm_note contains raw newlines (CSV unsafe)`);
    issues.failures++;
  }

  return issues;
}

// ─── Per-file QA runner ───────────────────────────────────────────────────────

interface FileQAResult {
  file: string;
  totalRows: number;
  imported: number;
  skipped: number;
  warnings: number;
  failures: number;
  records: CrmRecord[];
  skippedRows: { row: number; reason: string }[];
}

function runFileQA(csvPath: string): FileQAResult {
  const filename = path.basename(csvPath);
  header(`═══════════════════════════════════════════════════════════════`);
  header(`  QA: ${filename}`);
  header(`═══════════════════════════════════════════════════════════════`);

  const buffer = fs.readFileSync(csvPath);
  const parsed = parseCsv(buffer);

  info(`Headers: ${parsed.headers.join(" | ")}`);
  info(`Total raw rows: ${parsed.totalRows}`);

  const mapper = makeMapper(filename);
  const records: CrmRecord[] = [];
  const skippedRows: { row: number; reason: string }[] = [];
  let totalWarnings = 0;
  let totalFailures = 0;

  parsed.records.forEach((raw, idx) => {
    subheader(`  Row ${idx + 1}`);

    const mapped = mapper(raw, idx);
    const { record, skipReason } = normaliseRecord(mapped);

    if (record === null) {
      warn(`Row ${idx+1}: SKIPPED — ${skipReason}`);
      skippedRows.push({ row: idx, reason: skipReason });
      return;
    }

    const { warnings, failures } = validateRecord(record, idx, filename);
    totalWarnings += warnings;
    totalFailures += failures;
    records.push(record);

    // Show key field values
    info(`  → crm_note: "${record.crm_note.slice(0, 80)}${record.crm_note.length > 80 ? "…" : ""}"`);
    if (record.data_source)       info(`  → data_source: "${record.data_source}"`);
    if (record.possession_time)   info(`  → possession_time: "${record.possession_time}"`);
    if (record.lead_owner)        info(`  → lead_owner: "${record.lead_owner}"`);
    if (record.description)       info(`  → description: "${record.description.slice(0, 80)}"`);
  });

  const verdict = totalFailures > 0 ? `${C.red}FAIL${C.reset}` :
                  totalWarnings > 0 ? `${C.yellow}PASS WITH WARNINGS${C.reset}` :
                  `${C.green}PASS${C.reset}`;

  console.log(`\n  ${C.bold}Result:${C.reset} ${verdict}`);
  console.log(`  ${C.bold}Imported:${C.reset} ${records.length}  ${C.bold}Skipped:${C.reset} ${skippedRows.length}  ${C.bold}Warnings:${C.reset} ${totalWarnings}  ${C.bold}Failures:${C.reset} ${totalFailures}`);

  return {
    file: filename,
    totalRows: parsed.totalRows,
    imported: records.length,
    skipped: skippedRows.length,
    warnings: totalWarnings,
    failures: totalFailures,
    records,
    skippedRows,
  };
}

// ─── Unit tests for normalizer helpers ───────────────────────────────────────

function runNormalizerUnitTests() {
  header(`\n═══════════════════════════════════════════════════════════════`);
  header(`  UNIT TESTS — normalizer helpers`);
  header(`═══════════════════════════════════════════════════════════════`);

  const dateTests: [string, boolean][] = [
    ["2026-05-13 14:20:48",  true],   // DB-style
    ["2026-06-01 10:30:00",  true],   // DB-style
    ["13/05/2026",           true],   // DD/MM/YYYY
    ["10/6/2026",            true],   // D/M/YYYY
    ["2026-06-10 09:14:22",  true],   // DB-style
    ["2026-06-05",           true],   // YYYY-MM-DD
    ["not-a-date",           false],
    ["",                     false],
  ];

  subheader("normaliseDate()");
  dateTests.forEach(([input, shouldParse]) => {
    const out = normaliseDate(input);
    if (!shouldParse) {
      if (out === "") pass(`"${input}" → correctly returns ""`);
      else warn(`"${input}" → returned "${out}" (may be wrong)`);
    } else {
      if (!out) {
        fail(`"${input}" → returned empty (expected parseable date)`);
      } else {
        const d = new Date(out);
        if (isNaN(d.getTime())) fail(`"${input}" → "${out}" is not JS parseable`);
        else pass(`"${input}" → "${out}" ✓`);
      }
    }
  });

  subheader("parsePhone()");
  const phoneTests: [string, string, string][] = [
    ["+91-9988776655",  "+91", "9988776655"],
    ["9977665544",      "",    "9977665544"],
    ["+919876543210",   "+91", "9876543210"],
    ["919833445566",    "+91", "9833445566"],
    ["9876500001",      "",    "9876500001"],
    ["+91 98765-43210", "+91", "9876543210"],
    ["9912345678",      "",    "9912345678"],
  ];
  phoneTests.forEach(([input, expectedCC, expectedMobile]) => {
    const { countryCode, mobile } = parsePhone(input);
    const ccOk = countryCode === expectedCC;
    const mobOk = mobile === expectedMobile;
    if (ccOk && mobOk) pass(`"${input}" → cc="${countryCode}" mobile="${mobile}" ✓`);
    else fail(`"${input}" → cc="${countryCode}" (want "${expectedCC}"), mobile="${mobile}" (want "${expectedMobile}")`);
  });

  subheader("normaliseDataSource()");
  const dsTests: [string, string][] = [
    ["sarjapur plots",  "sarjapur_plots"],
    ["Sarjapur Plots",  "sarjapur_plots"],
    ["meridian tower",  "meridian_tower"],
    ["Eden Park",       "eden_park"],
    ["varah swamy",     "varah_swamy"],
    ["leads on demand", "leads_on_demand"],
    ["unknown project", ""],
    ["",                ""],
    ["sarjapur_plots",  "sarjapur_plots"],
  ];
  dsTests.forEach(([input, expected]) => {
    const out = normaliseDataSource(input);
    if (out === expected) pass(`"${input}" → "${out}" ✓`);
    else fail(`"${input}" → "${out}" (expected "${expected}")`);
  });

  subheader("normaliseCrmStatus()");
  const statusTests: [string, string][] = [
    ["GOOD_LEAD_FOLLOW_UP",    "GOOD_LEAD_FOLLOW_UP"],
    ["DID_NOT_CONNECT",        "DID_NOT_CONNECT"],
    ["BAD_LEAD",               "BAD_LEAD"],
    ["SALE_DONE",               "SALE_DONE"],
    ["RANDOM_VALUE",           "DID_NOT_CONNECT"],
    ["",                       "DID_NOT_CONNECT"],
    ["Hot Lead",               "DID_NOT_CONNECT"], // not in allow-list → normaliser defaults
  ];
  statusTests.forEach(([input, expected]) => {
    const out = normaliseCrmStatus(input);
    if (out === expected) pass(`"${input}" → "${out}" ✓`);
    else fail(`"${input}" → "${out}" (expected "${expected}")`);
  });
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`${C.bold}${C.cyan}\n╔════════════════════════════════════════╗`);
  console.log(`║  GrowEasy QA Validator                 ║`);
  console.log(`╚════════════════════════════════════════╝${C.reset}\n`);

  runNormalizerUnitTests();

  const csvDir = path.resolve(__dirname, "../../sample-csvs");
  const csvFiles = fs.readdirSync(csvDir)
    .filter(f => f.endsWith(".csv"))
    .sort();

  info(`\nFound ${csvFiles.length} sample CSV files: ${csvFiles.join(", ")}`);

  const results: FileQAResult[] = [];
  for (const f of csvFiles) {
    const res = runFileQA(path.join(csvDir, f));
    results.push(res);
  }

  // ── Final Summary ──────────────────────────────────────────────────────────
  header(`\n═══════════════════════════════════════════════════════════════`);
  header(`  FINAL SUMMARY`);
  header(`═══════════════════════════════════════════════════════════════`);

  console.log(
    `\n  ${"File".padEnd(38)} ${"Rows".padEnd(6)} ${"In".padEnd(5)} ${"Skip".padEnd(6)} ${"Warn".padEnd(6)} ${"Fail".padEnd(6)} Verdict`
  );
  console.log("  " + "─".repeat(90));

  for (const r of results) {
    const verdict =
      r.failures > 0 ? `${C.red}FAIL${C.reset}` :
      r.warnings > 0 ? `${C.yellow}WARN${C.reset}` :
      `${C.green}PASS${C.reset}`;

    console.log(
      `  ${r.file.padEnd(38)} ${String(r.totalRows).padEnd(6)} ${String(r.imported).padEnd(5)} ${String(r.skipped).padEnd(6)} ${String(r.warnings).padEnd(6)} ${String(r.failures).padEnd(6)} ${verdict}`
    );
  }

  const totalFails = results.reduce((s, r) => s + r.failures, 0);
  const totalWarns = results.reduce((s, r) => s + r.warnings, 0);

  console.log(`\n  ${C.bold}Total warnings: ${totalWarns}   Total failures: ${totalFails}${C.reset}`);

  if (totalFails === 0 && totalWarns === 0) {
    console.log(`\n  ${C.green}${C.bold}✓ All sample CSVs PASS validation${C.reset}`);
  } else if (totalFails === 0) {
    console.log(`\n  ${C.yellow}${C.bold}⚠ All files pass with minor warnings${C.reset}`);
  } else {
    console.log(`\n  ${C.red}${C.bold}✗ Some validations FAILED — see above${C.reset}`);
  }
}

main().catch(console.error);
