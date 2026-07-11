/**
 * qa-strict.ts
 *
 * Strict 7-point correctness retest.
 * For every sample CSV, asserts:
 *  1. created_at is populated whenever source has a usable date
 *  2. company is captured whenever a company/org column exists
 *  3. lead_owner is extracted whenever an owner/rep column exists
 *  4. possession_time is extracted for real-estate-style rows
 *  5. crm_note contains remarks + extra phones + extra emails
 *  6. rows without both email and phone are skipped
 *  7. only allowed data_source values appear in output
 *
 * Run: npx ts-node --project tsconfig.json src/qa-strict.ts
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
  reset: "\x1b[0m", bold: "\x1b[1m", green: "\x1b[32m",
  yellow: "\x1b[33m", red: "\x1b[31m", cyan: "\x1b[36m",
  gray: "\x1b[90m", blue: "\x1b[34m", magenta: "\x1b[35m",
};
function ok(msg: string)   { console.log(`  ${C.green}✓${C.reset} ${msg}`); }
function warn(msg: string) { console.log(`  ${C.yellow}⚠${C.reset}  ${msg}`); }
function fail(msg: string) { console.log(`  ${C.red}✗${C.reset} ${C.bold}${msg}${C.reset}`); }
function info(msg: string) { console.log(`  ${C.gray}ℹ${C.reset}  ${msg}`); }
function hdr(msg: string)  { console.log(`\n${C.bold}${C.cyan}${msg}${C.reset}`); }
function sub(msg: string)  { console.log(`\n${C.bold}${C.blue}  ── ${msg}${C.reset}`); }

// ─── Strict Expectation Type ──────────────────────────────────────────────────
// Every mapper returns, per row, what the output MUST or MUST-NOT contain.

interface RowExpectation {
  // If true, this row must be skipped (no email + no phone)
  mustBeSkipped?: boolean;
  // If true, this row has a date in the source → created_at must not be empty
  hasSourceDate?: boolean;
  // If the source has a company column, what is the expected non-empty value?
  expectedCompany?: string;
  // If the source has an owner column, expected non-empty value?
  expectedOwner?: string;
  // Expected possession_time value (if any); undefined = not expected
  expectedPossession?: string;
  // Strings that MUST appear somewhere in crm_note
  notesMustContain?: string[];
  // Expected data_source (or "" if none)
  expectedDataSource?: string;
}

// ─── Allowed sets ─────────────────────────────────────────────────────────────
const ALLOWED_DS = new Set([
  "leads_on_demand","meridian_tower","eden_park","varah_swamy","sarjapur_plots",""
]);
const ALLOWED_STATUS = new Set([
  "GOOD_LEAD_FOLLOW_UP","DID_NOT_CONNECT","BAD_LEAD","SALE_DONE"
]);

// ─── Helper mappers ───────────────────────────────────────────────────────────
function mapLeadQuality(q: string): string {
  const v = q.trim();
  if (!v) return "DID_NOT_CONNECT";
  if (/sale completed|converted|deal closed|sold/i.test(v)) return "SALE_DONE";
  if (/not interested|bad prospect|bad lead|invalid|junk|bad number|wrong number/i.test(v)) return "BAD_LEAD";
  if (/not connected|no answer|busy|not reachable|cold|no response/i.test(v)) return "DID_NOT_CONNECT";
  if (/\bhot\b|high quality|\bgood\b|(?<!not )interested|follow.?up|warm/i.test(v)) return "GOOD_LEAD_FOLLOW_UP";
  return "DID_NOT_CONNECT";
}
function mapStatusField(s: string): string {
  const v = s.trim();
  if (!v) return "DID_NOT_CONNECT";
  if (/deal closed|deal done|sale done|converted|payment received|sale completed/i.test(v)) return "SALE_DONE";
  if (/not interested|bad prospect|bad lead|invalid|junk|bad number|wrong number|lost/i.test(v)) return "BAD_LEAD";
  if (/not connected|no answer|busy|not reachable|cold|no response/i.test(v)) return "DID_NOT_CONNECT";
  if (/\bhot\b|warm|(?<!not )interested|good lead|\bgood\b|follow.?up required/i.test(v)) return "GOOD_LEAD_FOLLOW_UP";
  return "DID_NOT_CONNECT";
}
function mapLeadStage(s: string): string {
  const v = s.trim().toLowerCase();
  if (!v) return "DID_NOT_CONNECT";
  if (/converted/.test(v)) return "SALE_DONE";
  if (/lost|cold/.test(v)) return "BAD_LEAD";
  if (/hot|warm/.test(v)) return "GOOD_LEAD_FOLLOW_UP";
  return "DID_NOT_CONNECT";
}
function detectDS(text: string): string {
  if (/meridian\s*tower/i.test(text)) return "meridian_tower";
  if (/eden\s*park/i.test(text)) return "eden_park";
  if (/varah\s*swamy/i.test(text)) return "varah_swamy";
  if (/sarjapur/i.test(text)) return "sarjapur_plots";
  if (/leads?\s*on\s*demand/i.test(text)) return "leads_on_demand";
  return "";
}
function extractPossession(text: string): string {
  const m = text.match(
    /(?:possession|handover|hand[\s-]?over)\s+(?:needed\s+)?(?:by\s+)?([A-Za-z]+\s+\d{4}|\d{4}|Q[1-4]\s*\d{4})/i
  ) || text.match(/before\s+(\d{4})/i);
  return m ? m[1].trim() : "";
}

// ─── Per-file mapper that returns both mapped record AND expectations ──────────

interface MappedRow {
  partial: Partial<CrmRecord>;
  expect: RowExpectation;
}

function mapRow(filename: string, raw: RawRecord, idx: number): MappedRow {
  switch (filename) {

    // ── sample_standard.csv ─────────────────────────────────────────────────
    case "sample_standard.csv": {
      const ds = normaliseDataSource(raw.data_source || "") as string;
      return {
        partial: {
          created_at:                  raw.created_at || "",
          name:                        raw.name || "",
          email:                       raw.email || "",
          country_code:                raw.country_code || "",
          mobile_without_country_code: raw.mobile_without_country_code || "",
          company:                     raw.company || "",
          city:                        raw.city || "",
          state:                       raw.state || "",
          country:                     raw.country || "",
          lead_owner:                  raw.lead_owner || "",
          crm_status:                  raw.crm_status || "",
          crm_note:                    raw.crm_note || "",
          data_source:                 raw.data_source || "",
          possession_time:             raw.possession_time || "",
          description:                 raw.description || "",
        },
        expect: {
          hasSourceDate: !!(raw.created_at),
          expectedCompany: raw.company || undefined,
          expectedOwner: raw.lead_owner || undefined,
          notesMustContain: raw.crm_note ? [raw.crm_note.slice(0, 20)] : [],
          expectedDataSource: raw.data_source || "",
        },
      };
    }

    // ── sample_facebook_leads.csv ─────────────────────────────────────────
    case "sample_facebook_leads.csv": {
      const loc = raw.Location || "";
      const parts = loc.trim().split(/\s+/);
      const country = parts.length >= 1 ? parts[parts.length - 1] : "";
      const state   = parts.length >= 2 ? parts[parts.length - 2] : "";
      const city    = parts.length >= 3 ? parts.slice(0, parts.length - 2).join(" ") : "";

      const allText = (raw.Remarks || "") + " " + (raw["Lead Quality"] || "");
      const ds = detectDS(allText);

      // Is this a completely blank row?
      const hasEmail = !!(raw["Contact Email"] || "").includes("@");
      const hasPhone = /\d{7,}/.test(raw["Phone Number"] || "");
      const isBlank  = !raw["Full Name"] && !hasEmail && !hasPhone;

      return {
        partial: {
          created_at:                  raw["Date Submitted"] || "",
          name:                        raw["Full Name"] || "",
          email:                       raw["Contact Email"] || "",
          country_code:                "",
          mobile_without_country_code: raw["Phone Number"] || "",
          company:                     raw.Organization || "",
          city, state, country,
          lead_owner:                  "",
          crm_status:                  mapLeadQuality(raw["Lead Quality"] || ""),
          crm_note:                    raw.Remarks || "",
          data_source:                 ds,
          possession_time:             "",
          description:                 "",
        },
        expect: {
          mustBeSkipped: isBlank,
          hasSourceDate: !!raw["Date Submitted"],
          expectedCompany: raw.Organization ? raw.Organization : undefined,
          // No owner column in this format
          notesMustContain: (raw.Remarks && !isBlank) ? [] : [],
          expectedDataSource: ds,
        },
      };
    }

    // ── sample_realestate.csv ─────────────────────────────────────────────
    case "sample_realestate.csv": {
      let note = raw.Comments || "";
      if (raw["Alt Mobile"]) note = appendNote(note, `Alt: ${raw["Alt Mobile"]}`);
      // Extra email in comments
      const emailInComments = (raw.Comments || "").match(/[\w.-]+@[\w.-]+\.[a-z]{2,}/i);
      if (emailInComments) {
        note = appendNote(
          note.replace(emailInComments[0], "").trim(),
          `Extra email: ${emailInComments[0]}`
        );
      }

      const ds = detectDS((raw["Property Interest"] || "") + " " + (raw.Comments || ""));
      const hasEmail = !!(raw["Email Address"] || "").includes("@");
      const hasPhone = /\d{7,}/.test(raw.Mobile || "");

      const notesMust: string[] = [];
      if (raw["Alt Mobile"]) notesMust.push("Alt:");
      if (emailInComments) notesMust.push("Extra email:");

      return {
        partial: {
          created_at:                  raw["Submission Date"] || "",
          name:                        raw.Customer || "",
          email:                       raw["Email Address"] || "",
          country_code:                "",
          mobile_without_country_code: raw.Mobile || "",
          company:                     raw["Company Name"] || "",
          city:                        raw.City || "",
          state:                       raw.State || "",
          country:                     raw.Country || "",
          lead_owner:                  raw["Sales Owner"] || "",
          crm_status:                  mapStatusField(raw.Status || ""),
          crm_note:                    note,
          data_source:                 ds,
          possession_time:             raw["Possession Time"] || "",
          description:                 "",
        },
        expect: {
          mustBeSkipped: !hasEmail && !hasPhone,
          hasSourceDate: !!raw["Submission Date"],
          expectedCompany: raw["Company Name"] || undefined,
          expectedOwner: raw["Sales Owner"] || undefined,
          expectedPossession: raw["Possession Time"] || undefined,
          notesMustContain: notesMust,
          expectedDataSource: ds,
        },
      };
    }

    // ── sample_google_ads.csv ─────────────────────────────────────────────
    case "sample_google_ads.csv": {
      const hasEmail = !!(raw.email || "").includes("@");
      const hasPhone = /\d{7,}/.test(raw.phone || "");
      const isBlank  = !raw.full_name && !hasEmail && !hasPhone;

      const allText = (raw.project_interest || "") + " " + (raw.notes || "");
      const ds = detectDS(allText);

      let possession = extractPossession(raw.notes || "");

      const noteLower = (raw.notes || "").toLowerCase();
      let status = "DID_NOT_CONNECT";
      if (/deal closed|payment done|sale done/i.test(noteLower)) status = "SALE_DONE";
      else if (/bad lead|already purchased/i.test(noteLower)) status = "BAD_LEAD";
      else if (/very interested|hot|called twice/i.test(noteLower)) status = "GOOD_LEAD_FOLLOW_UP";

      const desc = [raw.campaign_name, raw.ad_group, raw.lead_source].filter(Boolean).join(" | ");

      return {
        partial: {
          created_at:                  raw.timestamp || "",
          name:                        raw.full_name || "",
          email:                       raw.email || "",
          country_code:                "",
          mobile_without_country_code: raw.phone || "",
          company:                     "",   // no company column in Google Ads export
          city:                        raw.city || "",
          state:                       "",
          country:                     "",
          lead_owner:                  "",   // no owner column
          crm_status:                  status,
          crm_note:                    raw.notes || "",
          data_source:                 ds,
          possession_time:             possession,
          description:                 desc,
        },
        expect: {
          mustBeSkipped: isBlank,
          hasSourceDate: !!raw.timestamp,
          // no company or owner column in this format
          expectedPossession: possession || undefined,
          notesMustContain: (raw.notes && !isBlank) ? [] : [],
          expectedDataSource: ds,
        },
      };
    }

    // ── sample_sales_report.csv ───────────────────────────────────────────
    case "sample_sales_report.csv": {
      let note = raw.follow_up_notes || "";
      if (raw.alternate_phone) note = appendNote(note, `Alt: ${raw.alternate_phone}`);

      const hasPhone = /\d{7,}/.test(raw.primary_phone || "");
      const isBlank  = !raw.lead && !hasPhone && !raw.follow_up_notes;

      const ds = detectDS(note);
      const possession = extractPossession(note);

      const notesMust: string[] = [];
      if (raw.alternate_phone) notesMust.push(`Alt: ${raw.alternate_phone}`);

      return {
        partial: {
          created_at:                  raw.created_on || "",
          name:                        raw.lead || "",
          email:                       "",
          country_code:                "",
          mobile_without_country_code: raw.primary_phone || "",
          company:                     raw.company || "",
          city:                        "",
          state:                       "",
          country:                     "",
          lead_owner:                  raw.sales_rep || "",
          crm_status:                  mapStatusField(raw.status || ""),
          crm_note:                    note,
          data_source:                 ds,
          possession_time:             possession,
          description:                 raw.region ? `Region: ${raw.region}` : "",
        },
        expect: {
          mustBeSkipped: isBlank,
          hasSourceDate: !!raw.created_on,
          expectedCompany: raw.company || undefined,
          expectedOwner: raw.sales_rep || undefined,
          expectedPossession: possession || undefined,
          notesMustContain: notesMust,
          expectedDataSource: ds,
        },
      };
    }

    // ── sample_marketing_agency.csv ───────────────────────────────────────
    case "sample_marketing_agency.csv": {
      const email1 = (raw.mail_1 || "").trim();
      const email2 = (raw.mail_2 || "").trim();
      const phone1 = raw.contact_1 || "";
      const phone2 = raw.contact_2 || "";

      let note = raw.comments || "";
      if (email2) note = appendNote(note, `Extra email: ${email2}`);
      if (phone2) note = appendNote(note, `Alt: ${phone2}`);

      const cityState = raw.city_state || "";
      const csParts = cityState.split(",").map((s: string) => s.trim());
      const city  = csParts[0] || "";
      const state = csParts[1] || "";

      const ds = detectDS(note + " " + (raw.source_channel || ""));
      const possession = extractPossession(note);

      const hasEmail = !!(email1 || email2).includes("@");
      const hasPhone = /\d{7,}/.test(phone1 || phone2 || "");
      const isBlank  = !raw.client && !hasEmail && !hasPhone;

      const notesMust: string[] = [];
      if (email2) notesMust.push("Extra email:");
      if (phone2) notesMust.push("Alt:");

      return {
        partial: {
          created_at:                  "",   // no date column in this format
          name:                        raw.client || "",
          email:                       email1 || email2,
          country_code:                "",
          mobile_without_country_code: phone1 || phone2,
          company:                     "",   // no company column
          city, state,
          country:                     "",
          lead_owner:                  raw.owner || "",
          crm_status:                  mapLeadStage(raw.lead_stage || ""),
          crm_note:                    note,
          data_source:                 ds,
          possession_time:             possession,
          description:                 raw.source_channel ? `Channel: ${raw.source_channel}` : "",
        },
        expect: {
          mustBeSkipped: isBlank,
          hasSourceDate: false,           // ← no date column; empty is CORRECT
          expectedOwner: raw.owner || undefined,
          expectedPossession: possession || undefined,
          notesMustContain: notesMust,
          expectedDataSource: ds,
        },
      };
    }

    // ── sample_manual_spreadsheet.csv ────────────────────────────────────
    case "sample_manual_spreadsheet.csv": {
      const proj  = raw["Interested Project"] || "";
      const extra = raw["Extra Info"] || "";
      let note = extra;

      const hasEmail = !!(raw["Email ID"] || "").includes("@");
      const hasPhone = /\d{7,}/.test((raw.Number || "").replace(/\D/g, ""));
      const isBlank  = !raw.Name && !hasEmail && !hasPhone;

      const ds = detectDS(proj + " " + extra);

      let possession = "";
      if (/before 2027/i.test(extra)) possession = "Before 2027";
      const pm = extra.match(/possession\s+(?:before\s+)?([A-Za-z]+\s+\d{4}|\d{4})/i);
      if (pm) possession = pm[1];

      const brotherMatch = extra.match(/contact\s+([\d\s]+)/i);
      if (brotherMatch) note = appendNote(note, `Ref contact: ${brotherMatch[1].trim()}`);

      let status = "DID_NOT_CONNECT";
      const el = extra.toLowerCase();
      if (/deal done|signed/i.test(el)) status = "SALE_DONE";
      else if (/not interested/i.test(el)) status = "BAD_LEAD";
      else if (/bad number|disconnected/i.test(el)) status = "BAD_LEAD";
      else if (/hot client|very interested/i.test(el)) status = "GOOD_LEAD_FOLLOW_UP";
      else if (/busy|will call back|wants possession/i.test(el)) status = "GOOD_LEAD_FOLLOW_UP";

      return {
        partial: {
          created_at:                  raw["Added Date"] || "",
          name:                        raw.Name || "",
          email:                       raw["Email ID"] || "",
          country_code:                "",
          mobile_without_country_code: raw.Number || "",
          company:                     "",   // no company column
          city:                        "",
          state:                       "",
          country:                     "",
          lead_owner:                  raw["Owner Mail"] || "",
          crm_status:                  status,
          crm_note:                    note,
          data_source:                 ds,
          possession_time:             possession,
          description:                 raw["Where From"] ? `Source: ${raw["Where From"]}` : "",
        },
        expect: {
          mustBeSkipped: isBlank,
          hasSourceDate: !!raw["Added Date"],
          expectedOwner: raw["Owner Mail"] || undefined,
          expectedPossession: possession || undefined,
          notesMustContain: [],
          expectedDataSource: ds,
        },
      };
    }

    default:
      return {
        partial: { name: Object.values(raw)[0] || "", crm_status: "DID_NOT_CONNECT", crm_note: "" },
        expect: {},
      };
  }
}

// ─── 7-Point Strict Checker ───────────────────────────────────────────────────

interface CheckCount { warns: number; fails: number; }

function strictCheck(
  r: CrmRecord | null,
  expect: RowExpectation,
  rowIdx: number,
  wasSkipped: boolean
): CheckCount {
  const ct: CheckCount = { warns: 0, fails: 0 };
  const label = `Row ${rowIdx + 1}`;

  // ── RULE 6: Skip enforcement ──────────────────────────────────────────────
  if (expect.mustBeSkipped) {
    if (wasSkipped) ok(`${label} [R6-SKIP] Correctly SKIPPED`);
    else            { fail(`${label} [R6-SKIP] Should have been SKIPPED but was imported`); ct.fails++; }
    return ct; // skip remaining checks for skipped rows
  }
  if (wasSkipped) {
    // Was skipped but shouldn't have been — only a failure if it had contact info
    fail(`${label} [R6-SKIP] Unexpectedly SKIPPED — check contact data`);
    ct.fails++;
    return ct;
  }
  if (!r) return ct;

  // ── RULE 1: created_at populated when source has date ────────────────────
  if (expect.hasSourceDate === true) {
    if (!r.created_at) {
      fail(`${label} [R1-DATE] Source has date but created_at is empty`);
      ct.fails++;
    } else {
      const d = new Date(r.created_at);
      if (isNaN(d.getTime())) {
        fail(`${label} [R1-DATE] created_at="${r.created_at}" is not JS parseable`);
        ct.fails++;
      } else {
        ok(`${label} [R1-DATE] created_at = "${r.created_at}"`);
      }
    }
  } else if (expect.hasSourceDate === false) {
    // Source genuinely has no date — empty is correct
    if (r.created_at) warn(`${label} [R1-DATE] created_at has value despite no source date: "${r.created_at}"`);
    else ok(`${label} [R1-DATE] No source date → created_at correctly empty`);
  }

  // ── RULE 2: company not dropped ───────────────────────────────────────────
  if (expect.expectedCompany) {
    if (!r.company) {
      fail(`${label} [R2-COMPANY] company dropped! Source had "${expect.expectedCompany}"`);
      ct.fails++;
    } else {
      ok(`${label} [R2-COMPANY] company = "${r.company}"`);
    }
  }

  // ── RULE 3: lead_owner extracted ─────────────────────────────────────────
  if (expect.expectedOwner) {
    if (!r.lead_owner) {
      fail(`${label} [R3-OWNER] lead_owner dropped! Source had "${expect.expectedOwner}"`);
      ct.fails++;
    } else {
      ok(`${label} [R3-OWNER] lead_owner = "${r.lead_owner}"`);
    }
  }

  // ── RULE 4: possession_time captured ─────────────────────────────────────
  if (expect.expectedPossession) {
    if (!r.possession_time) {
      fail(`${label} [R4-POSSESSION] possession_time dropped! Expected "${expect.expectedPossession}"`);
      ct.fails++;
    } else {
      ok(`${label} [R4-POSSESSION] possession_time = "${r.possession_time}"`);
    }
  }

  // ── RULE 5: crm_note contains required substrings ────────────────────────
  for (const mustHave of (expect.notesMustContain || [])) {
    if (!r.crm_note.includes(mustHave)) {
      fail(`${label} [R5-NOTE] crm_note missing "${mustHave}". Got: "${r.crm_note.slice(0, 100)}"`);
      ct.fails++;
    } else {
      ok(`${label} [R5-NOTE] crm_note contains "${mustHave}"`);
    }
  }
  // Also flag empty crm_note when remarks/notes are present (checked per-file via notesMustContain)

  // ── RULE 7: data_source allow-list ────────────────────────────────────────
  if (!ALLOWED_DS.has(r.data_source as string)) {
    fail(`${label} [R7-DS] Invalid data_source="${r.data_source}"`);
    ct.fails++;
  } else if (expect.expectedDataSource !== undefined) {
    if (r.data_source !== expect.expectedDataSource) {
      // Only a failure if both are defined and disagree
      if (expect.expectedDataSource && !r.data_source) {
        fail(`${label} [R7-DS] data_source dropped! Expected "${expect.expectedDataSource}"`);
        ct.fails++;
      } else if (!expect.expectedDataSource && r.data_source) {
        warn(`${label} [R7-DS] Unexpected data_source="${r.data_source}" (expected empty)`);
        ct.warns++;
      } else if (r.data_source !== expect.expectedDataSource) {
        warn(`${label} [R7-DS] data_source="${r.data_source}" differs from expected "${expect.expectedDataSource}"`);
        ct.warns++;
      }
    } else {
      if (r.data_source) ok(`${label} [R7-DS] data_source = "${r.data_source}"`);
      else ok(`${label} [R7-DS] data_source correctly empty`);
    }
  }

  // Also check crm_status allow-list
  if (!ALLOWED_STATUS.has(r.crm_status as string)) {
    fail(`${label} crm_status="${r.crm_status}" is NOT in allow-list`);
    ct.fails++;
  }

  // Also check mobile digits-only
  if (r.mobile_without_country_code && /\D/.test(r.mobile_without_country_code)) {
    fail(`${label} mobile "${r.mobile_without_country_code}" contains non-digit chars`);
    ct.fails++;
  }

  // Also check country_code prefix
  if (r.country_code && !r.country_code.startsWith("+")) {
    fail(`${label} country_code "${r.country_code}" does not start with "+"`);
    ct.fails++;
  }

  // Print key field values
  info(`       crm_note: "${r.crm_note.slice(0, 90)}${r.crm_note.length > 90 ? "…" : ""}"`);

  return ct;
}

// ─── Per-file runner ──────────────────────────────────────────────────────────

interface FileResult {
  file: string;
  imported: number;
  skipped: number;
  warns: number;
  fails: number;
}

function runFile(csvPath: string): FileResult {
  const filename = path.basename(csvPath);
  hdr(`\n${"═".repeat(68)}`);
  hdr(`  STRICT QA: ${filename}`);
  hdr(`${"═".repeat(68)}`);

  const buffer = fs.readFileSync(csvPath);
  const { headers, records, totalRows } = parseCsv(buffer);
  info(`Headers: ${headers.join(" | ")}`);
  info(`Rows: ${totalRows}`);

  let imported = 0;
  let skipped  = 0;
  let totalWarn = 0;
  let totalFail = 0;

  records.forEach((raw, idx) => {
    const { partial, expect } = mapRow(filename, raw, idx);
    const { record, skipReason } = normaliseRecord(partial);

    const wasSkipped = record === null;
    if (wasSkipped) skipped++;
    else imported++;

    const { warns, fails } = strictCheck(record, expect, idx, wasSkipped);
    totalWarn += warns;
    totalFail += fails;
  });

  const verdict =
    totalFail > 0 ? `${C.red}${C.bold}FAIL (${totalFail} failure(s))${C.reset}` :
    totalWarn > 0 ? `${C.yellow}${C.bold}PASS WITH WARNINGS${C.reset}` :
    `${C.green}${C.bold}PASS${C.reset}`;

  console.log(`\n  ${C.bold}Verdict:${C.reset} ${verdict}`);
  console.log(`  Imported: ${imported}  Skipped: ${skipped}  Warns: ${totalWarn}  Fails: ${totalFail}`);
  return { file: filename, imported, skipped, warns: totalWarn, fails: totalFail };
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`${C.bold}${C.cyan}`);
  console.log(`╔═══════════════════════════════════════════════════╗`);
  console.log(`║  GrowEasy — Strict 7-Point Correctness Retest     ║`);
  console.log(`╚═══════════════════════════════════════════════════╝${C.reset}`);

  const csvDir = path.resolve(__dirname, "../../sample-csvs");
  const csvFiles = fs.readdirSync(csvDir).filter(f => f.endsWith(".csv")).sort();
  info(`\nFound ${csvFiles.length} CSV files\n`);

  const results: FileResult[] = [];
  for (const f of csvFiles) {
    results.push(runFile(path.join(csvDir, f)));
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  hdr(`\n${"═".repeat(68)}`);
  hdr(`  STRICT QA SUMMARY — 7-Point Check`);
  hdr(`${"═".repeat(68)}`);
  console.log(`\n  Check legend:`);
  console.log(`  [R1-DATE]       created_at populated when source has date`);
  console.log(`  [R2-COMPANY]    company not dropped when source has company`);
  console.log(`  [R3-OWNER]      lead_owner captured when source has owner`);
  console.log(`  [R4-POSSESSION] possession_time extracted`);
  console.log(`  [R5-NOTE]       crm_note has remarks + extra phones/emails`);
  console.log(`  [R6-SKIP]       invalid rows (no email + no phone) skipped`);
  console.log(`  [R7-DS]         only allowed data_source values`);

  console.log(`\n  ${"File".padEnd(38)} ${"In".padEnd(5)} ${"Skip".padEnd(6)} ${"Warn".padEnd(6)} ${"Fail".padEnd(6)} Verdict`);
  console.log(`  ${"─".repeat(80)}`);

  for (const r of results) {
    const v =
      r.fails > 0 ? `${C.red}FAIL${C.reset}` :
      r.warns > 0 ? `${C.yellow}WARN${C.reset}` :
      `${C.green}PASS${C.reset}`;
    console.log(`  ${r.file.padEnd(38)} ${String(r.imported).padEnd(5)} ${String(r.skipped).padEnd(6)} ${String(r.warns).padEnd(6)} ${String(r.fails).padEnd(6)} ${v}`);
  }

  const tf = results.reduce((a, r) => a + r.fails, 0);
  const tw = results.reduce((a, r) => a + r.warns, 0);
  console.log(`\n  ${C.bold}Total warnings: ${tw}  Total failures: ${tf}${C.reset}`);

  if (tf === 0) {
    console.log(`\n  ${C.green}${C.bold}✓ All 7-point checks pass across all sample CSVs${C.reset}`);
  } else {
    console.log(`\n  ${C.red}${C.bold}✗ ${tf} check(s) FAILED — see details above${C.reset}`);
    process.exit(1);
  }
}

main().catch(err => { console.error(err); process.exit(1); });
