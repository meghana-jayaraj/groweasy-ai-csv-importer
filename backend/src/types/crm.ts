// CRM Field Types for GrowEasy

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

/** Represents a batch-level AI failure (distinct from a legitimately skipped record) */
export interface BatchFailure {
  batchIndex: number;
  batchNumber: number;
  recordCount: number;
  error: string;
}

export interface ImportResult {
  success: boolean;
  summary: {
    totalRows: number;
    imported: number;
    skipped: number;
    failedBatches: number;
  };
  parsedRecords: CrmRecord[];
  skippedRecords: SkippedRecord[];
  batchFailures: BatchFailure[];
  /** @deprecated Use summary.imported instead */
  totalImported?: number;
  /** @deprecated Use summary.skipped instead */
  totalSkipped?: number;
  /** @deprecated Use parsedRecords instead */
  records?: CrmRecord[];
}

export interface BatchProcessingUpdate {
  batchNumber: number;
  totalBatches: number;
  processedRecords: number;
  totalRecords: number;
}

export type RawRecord = Record<string, string>;
