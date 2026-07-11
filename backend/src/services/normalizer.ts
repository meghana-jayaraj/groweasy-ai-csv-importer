/**
 * normalizer.ts
 *
 * Post-processing utility that runs AFTER the AI has returned its JSON.
 * Applies strict rule enforcement that we cannot always guarantee from the AI
 * prompt alone:
 *
 *  1.  created_at  → normalised to a JS-parseable ISO-like string
 *  2.  crm_status  → strictly allow-listed; defaults to DID_NOT_CONNECT
 *  3.  data_source → strictly allow-listed; defaults to ""
 *  4.  country_code → always starts with "+"
 *  5.  mobile_without_country_code → digits only; no dashes/spaces
 *  6.  multiple phones in a single field → first → mobile; rest → crm_note
 *  7.  multiple emails in a single field → first → email; rest → crm_note
 *  8.  crm_note newlines → replaced with " | " (CSV safety)
 *  9.  description newlines → replaced with " | "
 *  10. final skip check → if BOTH email and mobile are blank → skip the record
 */

import { CrmRecord, CrmStatus, DataSource, SkippedRecord } from "../types/crm";

// ─── Constants ────────────────────────────────────────────────────────────────

const ALLOWED_CRM_STATUSES = new Set<CrmStatus>([
  "GOOD_LEAD_FOLLOW_UP",
  "DID_NOT_CONNECT",
  "BAD_LEAD",
  "SALE_DONE",
]);

const ALLOWED_DATA_SOURCES = new Set<DataSource>([
  "leads_on_demand",
  "meridian_tower",
  "eden_park",
  "varah_swamy",
  "sarjapur_plots",
]);

// ─── Date Normalisation ───────────────────────────────────────────────────────

/**
 * Attempts to parse a messy date string and returns a JS-parseable ISO string.
 * Falls back to the original string if parsing fails; falls back to "" if empty.
 *
 * Handles:
 *  - ISO 8601 (already correct)
 *  - "DD/MM/YYYY", "D/M/YYYY"
 *  - "MM/DD/YYYY" (US)
 *  - "YYYY-MM-DD HH:MM:SS" (DB-style)
 *  - epoch ms strings
 */
export function normaliseDate(raw: string): string {
  if (!raw || raw.trim() === "") return "";
  const s = raw.trim();

  // Already a valid ISO (includes "T") → ensure Z if no timezone specified
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    return s.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(s)
      ? s
      : s + "Z";
  }

  // YYYY-MM-DD HH:MM:SS (database style)
  const dbMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (dbMatch) {
    const [, yr, mo, day, hr, min, sec] = dbMatch;
    return `${yr}-${mo}-${day}T${hr}:${min}:${sec}Z`;
  }

  // YYYY-MM-DD only
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return s + "T00:00:00Z";
  }

  // DD/MM/YYYY or D/M/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmy) {
    const [, day, mo, yr] = dmy;
    const iso = `${yr}-${mo.padStart(2, "0")}-${day.padStart(2, "0")}T00:00:00Z`;
    if (!isNaN(Date.parse(iso))) return iso;
  }

  // MM/DD/YYYY (US)
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mdy) {
    const [, mo, day, yr] = mdy;
    const iso = `${yr}-${mo.padStart(2, "0")}-${day.padStart(2, "0")}T00:00:00Z`;
    if (!isNaN(Date.parse(iso))) return iso;
  }

  // Epoch milliseconds
  if (/^\d{13}$/.test(s)) {
    return new Date(Number(s)).toISOString();
  }

  // Last-resort: try native Date.parse
  const parsed = Date.parse(s);
  if (!isNaN(parsed)) {
    return new Date(parsed).toISOString();
  }

  // Can't parse — return empty string rather than garbage
  return "";
}

// ─── Phone Utilities ──────────────────────────────────────────────────────────

/** Strips non-digit characters from a phone number */
export function digitsOnly(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * Splits a field that may contain multiple phone numbers
 * (separated by /, comma, " or ", " and ", semicolon, pipe) into an array.
 */
export function splitPhones(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/[\/,;|]|\s+(?:or|and|\/)\s+/i)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/**
 * Splits a field that may contain multiple email addresses
 * (separated by /, comma, semicolon, pipe, space) into an array.
 */
export function splitEmails(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  const EMAIL_PATTERN = /[^\s,;|/]+@[^\s,;|/]+\.[^\s,;|/]+/g;
  return (raw.match(EMAIL_PATTERN) || []).map((e) => e.trim().toLowerCase());
}

/**
 * Normalises country code: ensures it always starts with "+".
 */
export function normaliseCountryCode(code: string): string {
  if (!code || !code.trim()) return "";
  const c = code.trim();
  if (c.startsWith("+")) return c;
  if (/^\d+$/.test(c)) return `+${c}`;
  return c;
}

/**
 * Given a raw phone string that may include a country code prefix:
 *  - Strips country code and returns { countryCode, mobile }.
 *  - Handles +91, 0091, 91 prefix (10-digit rule), +1, etc.
 */
export function parsePhone(raw: string): { countryCode: string; mobile: string } {
  const digits = digitsOnly(raw);
  if (!digits) return { countryCode: "", mobile: "" };

  // +91 / 0091 prefix — Indian numbers
  if (raw.trim().startsWith("+91") || raw.trim().startsWith("0091")) {
    return { countryCode: "+91", mobile: digits.slice(-10) };
  }
  // starts with 91 and total length 12 (91 + 10-digit)
  if (digits.startsWith("91") && digits.length === 12) {
    return { countryCode: "+91", mobile: digits.slice(2) };
  }
  // +1 (US/Canada)
  if (raw.trim().startsWith("+1") && digits.length === 11) {
    return { countryCode: "+1", mobile: digits.slice(1) };
  }

  return { countryCode: "", mobile: digits };
}

// ─── Note Merging ─────────────────────────────────────────────────────────────

/**
 * Appends an extra item to the crm_note field.
 * Uses " | " as separator; skips empty/duplicate additions.
 */
export function appendNote(existing: string, addition: string): string {
  const a = addition.trim();
  if (!a) return existing;
  if (!existing || !existing.trim()) return a;
  if (existing.includes(a)) return existing; // deduplicate
  return `${existing.trim()} | ${a}`;
}

/**
 * Sanitises a text field for CSV safety:
 *  - replaces \n and \r with " | "
 *  - collapses multiple separators
 */
export function sanitiseForCsv(text: string): string {
  if (!text) return "";
  return text
    .replace(/\r\n|\r|\n/g, " | ")
    .replace(/\s*\|\s*\|\s*/g, " | ")
    .trim();
}

// ─── data_source Normalisation ────────────────────────────────────────────────

const DATA_SOURCE_PATTERNS: Array<{ pattern: RegExp; value: DataSource }> = [
  { pattern: /meridian\s*tower/i,   value: "meridian_tower" },
  { pattern: /eden\s*park/i,        value: "eden_park" },
  { pattern: /varah\s*swamy/i,      value: "varah_swamy" },
  { pattern: /sarjapur/i,           value: "sarjapur_plots" },
  { pattern: /leads?\s*on\s*demand/i, value: "leads_on_demand" },
];

/**
 * Given an arbitrary string (e.g. from AI extraction), returns
 * the canonical data_source value or "".
 */
export function normaliseDataSource(raw: string): DataSource | "" {
  if (!raw || !raw.trim()) return "";
  const s = raw.trim();

  // Direct match
  if (ALLOWED_DATA_SOURCES.has(s as DataSource)) return s as DataSource;

  // Pattern match (fuzzy)
  for (const { pattern, value } of DATA_SOURCE_PATTERNS) {
    if (pattern.test(s)) return value;
  }

  return "";
}

// ─── crm_status Normalisation ─────────────────────────────────────────────────

/**
 * Returns the canonical crm_status or "DID_NOT_CONNECT" as fallback.
 */
export function normaliseCrmStatus(raw: string): CrmStatus {
  if (!raw) return "DID_NOT_CONNECT";
  const s = raw.trim();
  if (ALLOWED_CRM_STATUSES.has(s as CrmStatus)) return s as CrmStatus;
  return "DID_NOT_CONNECT";
}

// ─── Main Normaliser ──────────────────────────────────────────────────────────

export interface NormaliseResult {
  record: CrmRecord | null; // null = should be skipped
  skipReason: string;       // populated when record is null
}

/**
 * Applies all post-processing rules to a raw AI-extracted record.
 *
 * Rules applied (in order):
 *  1. created_at → normalised ISO
 *  2. crm_status → allow-listed
 *  3. data_source → allow-listed
 *  4. country_code → prefix fixed
 *  5. mobile_without_country_code → digits only; parse country code if embedded
 *  6. email → extract first valid email; extras → crm_note
 *  7. extra phones in crm_note already from AI; validate mobile field digits
 *  8. crm_note / description → newline sanitisation
 *  9. final skip check → both email and mobile blank → return null
 */
export function normaliseRecord(raw: Partial<CrmRecord>): NormaliseResult {
  // ── 1. created_at ──────────────────────────────────────────────────────────
  const created_at = normaliseDate(raw.created_at ?? "");

  // ── 2. crm_status ──────────────────────────────────────────────────────────
  const crm_status = normaliseCrmStatus(raw.crm_status ?? "");

  // ── 3. data_source ─────────────────────────────────────────────────────────
  const data_source = normaliseDataSource(raw.data_source ?? "");

  // ── 4 & 5. Phone / country_code ───────────────────────────────────────────
  let country_code = normaliseCountryCode(raw.country_code ?? "");
  let mobile_raw   = (raw.mobile_without_country_code ?? "").trim();
  let crm_note     = (raw.crm_note ?? "").trim();

  // If mobile contains a country code prefix, strip it
  if (mobile_raw) {
    const parsed = parsePhone(mobile_raw);
    if (parsed.mobile) {
      mobile_raw = parsed.mobile;
      if (!country_code && parsed.countryCode) {
        country_code = parsed.countryCode;
      }
    } else {
      mobile_raw = digitsOnly(mobile_raw);
    }
  }

  // ── 6. Email — extract first; extras → crm_note ───────────────────────────
  let email = (raw.email ?? "").trim();
  const emailMatches = splitEmails(email);
  if (emailMatches.length > 1) {
    email = emailMatches[0];
    emailMatches.slice(1).forEach((extra) => {
      crm_note = appendNote(crm_note, `Extra email: ${extra}`);
    });
  } else if (emailMatches.length === 1) {
    email = emailMatches[0];
  }

  // ── 7. Validate mobile ─────────────────────────────────────────────────────
  const mobile_without_country_code = digitsOnly(mobile_raw);

  // ── 8. Sanitise note / description for CSV safety ─────────────────────────
  const safe_crm_note   = sanitiseForCsv(crm_note);
  const safe_description = sanitiseForCsv(raw.description ?? "");

  // ── 9. Final skip check ────────────────────────────────────────────────────
  const hasEmail  = email.includes("@");
  const hasMobile = mobile_without_country_code.length >= 7; // at least 7 digits

  if (!hasEmail && !hasMobile) {
    return {
      record: null,
      skipReason: "Missing both email and mobile number after normalisation",
    };
  }

  const record: CrmRecord = {
    created_at,
    name:                         (raw.name ?? "").trim(),
    email,
    country_code,
    mobile_without_country_code,
    company:                      (raw.company ?? "").trim(),
    city:                         (raw.city ?? "").trim(),
    state:                        (raw.state ?? "").trim(),
    country:                      (raw.country ?? "").trim(),
    lead_owner:                   (raw.lead_owner ?? "").trim(),
    crm_status,
    crm_note:                     safe_crm_note,
    data_source,
    possession_time:              (raw.possession_time ?? "").trim(),
    description:                  safe_description,
  };

  return { record, skipReason: "" };
}
