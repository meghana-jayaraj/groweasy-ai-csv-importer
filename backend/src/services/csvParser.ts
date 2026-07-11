import { parse } from "csv-parse/sync";
import { RawRecord } from "../types/crm";

export interface ParsedCsv {
  headers: string[];
  records: RawRecord[];
  totalRows: number;
}

/**
 * Parses a CSV buffer into structured records.
 * Handles different delimiters, quoted fields, BOM characters, etc.
 */
export function parseCsv(buffer: Buffer): ParsedCsv {
  // Remove BOM if present
  let content = buffer.toString("utf-8");
  if (content.charCodeAt(0) === 0xfeff) {
    content = content.slice(1);
  }

  // Auto-detect delimiter (comma, semicolon, tab)
  const delimiter = detectDelimiter(content);

  const rawRecords = parse(content, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    delimiter,
    relax_column_count: true,
    bom: true,
  }) as RawRecord[];

  if (rawRecords.length === 0) {
    throw new Error("CSV file is empty or has no valid rows.");
  }

  const headers = Object.keys(rawRecords[0]);

  return {
    headers,
    records: rawRecords,
    totalRows: rawRecords.length,
  };
}

/**
 * Detects the delimiter used in the CSV content.
 */
function detectDelimiter(content: string): string {
  const firstLine = content.split("\n")[0];
  const delimiters = [",", ";", "\t", "|"];

  let maxCount = 0;
  let detected = ",";

  for (const d of delimiters) {
    const count = (firstLine.match(new RegExp(`\\${d}`, "g")) || []).length;
    if (count > maxCount) {
      maxCount = count;
      detected = d;
    }
  }

  return detected;
}
