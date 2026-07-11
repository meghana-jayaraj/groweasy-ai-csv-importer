export type CrmStatus =
  | "GOOD_LEAD_FOLLOW_UP"
  | "DID_NOT_CONNECT"
  | "BAD_LEAD"
  | "SALE_DONE";

export type DataSource =
  | "leads_on_demand"
  | "meridian_tower"
  | "eden_park"
  | "varah_swamy"
  | "sarjapur_plots"
  | "";

export interface CrmRecord {
  created_at: string;
  name: string;
  email: string;
  country_code: string;
  mobile_without_country_code: string;
  company: string;
  city: string;
  state: string;
  country: string;
  lead_owner: string;
  crm_status: CrmStatus | string;
  crm_note: string;
  data_source: DataSource | string;
  possession_time: string;
  description: string;
}

export interface SkippedRecord {
  row: number;
  reason: string;
  data: Record<string, string>;
}

/** Represents a batch-level AI failure (distinct from legitimately skipped records) */
export interface BatchFailure {
  batchIndex: number;
  batchNumber: number;
  recordCount: number;
  error: string;
}

export interface ImportResult {
  success: boolean;
  /** Present on success */
  summary?: {
    totalRows: number;
    imported: number;
    skipped: number;
    failedBatches: number;
  };
  /** Imported CRM records */
  parsedRecords?: CrmRecord[];
  /** Records skipped due to missing contact info (legitimate skips) */
  skippedRecords?: SkippedRecord[];
  /** AI-level batch failures — NOT the same as skipped records */
  batchFailures?: BatchFailure[];
  /** Error message (present when success=false) */
  message?: string;
  /** @deprecated Use parsedRecords */
  records?: CrmRecord[];
  /** @deprecated Use summary.imported */
  totalImported?: number;
  /** @deprecated Use summary.skipped */
  totalSkipped?: number;
}

export interface PreviewResult {
  success: boolean;
  headers: string[];
  records: Record<string, string>[];
  totalRows: number;
}

export interface ProgressUpdate {
  batchNumber: number;
  totalBatches: number;
  processedRecords: number;
  totalRecords: number;
  message: string;
}
