import { Router, Request, Response } from "express";
import multer from "multer";
import { parseCsv } from "../services/csvParser";
import { extractCrmFields, BATCH_SIZE } from "../services/aiExtractor";
import { ImportResult } from "../types/crm";

const router = Router();

// Multer config — store file in memory
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (_req, file, cb) => {
    if (
      file.mimetype === "text/csv" ||
      file.mimetype === "application/vnd.ms-excel" ||
      file.originalname.endsWith(".csv")
    ) {
      cb(null, true);
    } else {
      cb(new Error("Only CSV files are allowed."));
    }
  },
});

/**
 * POST /api/import
 * Accepts a CSV file, parses it, and extracts CRM fields using AI.
 *
 * Success response shape:
 * {
 *   "success": true,
 *   "summary": { "totalRows": N, "imported": N, "skipped": N, "failedBatches": N },
 *   "parsedRecords": [...CrmRecord],
 *   "skippedRecords": [...SkippedRecord],
 *   "batchFailures": [...BatchFailure]
 * }
 *
 * If ALL batches failed (complete AI outage):
 * {
 *   "success": false,
 *   "message": "AI extraction failed for all batches. ...",
 *   "batchFailures": [...BatchFailure]
 * }
 */
router.post(
  "/import",
  upload.single("file"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      // Validate file uploaded
      if (!req.file) {
        res.status(400).json({
          success: false,
          message: "No CSV file uploaded. Please upload a file with field name 'file'.",
        });
        return;
      }

      // ── Step 1: Parse CSV ──────────────────────────────────────────────────
      let parsed;
      try {
        parsed = parseCsv(req.file.buffer);
      } catch (parseError) {
        res.status(400).json({
          success: false,
          message: `CSV parsing failed: ${(parseError as Error).message}`,
        });
        return;
      }

      console.log(
        `Parsed ${parsed.totalRows} records with headers: ${parsed.headers.join(", ")}`
      );

      // ── Step 2: AI Extraction ──────────────────────────────────────────────
      const progressLog: string[] = [];
      const result = await extractCrmFields(
        parsed.headers,
        parsed.records,
        (update) => {
          progressLog.push(update.message);
          console.log(`[${update.batchNumber}/${update.totalBatches}] ${update.message}`);
        }
      );

      const { records, skippedRecords, batchFailures } = result;

      // ── Step 3: Check for complete AI failure ──────────────────────────────
      // If EVERY batch failed and we have zero extracted records, it's a hard failure
      const totalBatches = Math.ceil(parsed.totalRows / BATCH_SIZE);
      const allBatchesFailed =
        batchFailures.length > 0 &&
        batchFailures.length === totalBatches &&
        records.length === 0;

      if (allBatchesFailed) {
        res.status(502).json({
          success: false,
          message:
            "AI extraction failed for all batches. The Gemini AI service returned errors. " +
            "Please check your GEMINI_API_KEY and model availability, then retry.",
          batchFailures,
          summary: {
            totalRows: parsed.totalRows,
            imported: 0,
            skipped: 0,
            failedBatches: batchFailures.length,
          },
          parsedRecords: [],
          skippedRecords: [],
        });
        return;
      }

      // ── Step 4: Return structured success response ──────────────────────────
      const importResult: ImportResult = {
        success: true,
        summary: {
          totalRows: parsed.totalRows,
          imported: records.length,
          skipped: skippedRecords.length,
          failedBatches: batchFailures.length,
        },
        parsedRecords: records,
        skippedRecords,
        batchFailures,
        // Backward-compat aliases (deprecated but kept for safety)
        totalImported: records.length,
        totalSkipped: skippedRecords.length,
        records,
      };

      console.log(
        `Import complete: ${records.length} imported, ${skippedRecords.length} skipped, ${batchFailures.length} batch failure(s).`
      );

      res.status(200).json(importResult);
    } catch (error) {
      console.error("Import error:", error);
      res.status(500).json({
        success: false,
        message: `Import failed: ${(error as Error).message}`,
        batchFailures: [],
        summary: { totalRows: 0, imported: 0, skipped: 0, failedBatches: 0 },
        parsedRecords: [],
        skippedRecords: [],
      });
    }
  }
);

/**
 * POST /api/preview
 * Parses the CSV and returns headers + preview rows (NO AI processing).
 */
router.post(
  "/preview",
  upload.single("file"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({
          success: false,
          error: "No CSV file uploaded.",
        });
        return;
      }

      const parsed = parseCsv(req.file.buffer);

      res.status(200).json({
        success: true,
        headers: parsed.headers,
        records: parsed.records,
        totalRows: parsed.totalRows,
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: `CSV parsing failed: ${(error as Error).message}`,
      });
    }
  }
);

export default router;
