"use client";

import React, { useState, useEffect } from "react";
import { CrmRecord, SkippedRecord, BatchFailure } from "@/types/crm";

interface ResultTableProps {
  records: CrmRecord[];
  skippedRecords: SkippedRecord[];
  batchFailures: BatchFailure[];
  totalImported: number;
  totalSkipped: number;
  onReset: () => void;
}

type ActiveTab = "all" | "imported" | "skipped";

// Columns shown in the result table UI
const TABLE_COLUMNS: { key: keyof CrmRecord; label: string }[] = [
  { key: "created_at",                    label: "Created At" },
  { key: "name",                          label: "Name" },
  { key: "email",                         label: "Email" },
  { key: "country_code",                  label: "Code" },
  { key: "mobile_without_country_code",   label: "Phone" },
  { key: "company",                       label: "Company" },
  { key: "city",                          label: "City" },
  { key: "state",                         label: "State" },
  { key: "country",                       label: "Country" },
  { key: "crm_status",                    label: "CRM Status" },
  { key: "data_source",                   label: "Source" },
  { key: "lead_owner",                    label: "Owner" },
  { key: "possession_time",               label: "Possession" },
  { key: "crm_note",                      label: "Notes" },
];

// ALL columns exported to JSON / CSV (full schema)
const ALL_EXPORT_COLUMNS: (keyof CrmRecord)[] = [
  "created_at", "name", "email", "country_code",
  "mobile_without_country_code", "company", "city", "state", "country",
  "lead_owner", "crm_status", "crm_note", "data_source",
  "possession_time", "description",
];

const DATA_SOURCE_LABELS: Record<string, string> = {
  leads_on_demand: "Leads on Demand",
  meridian_tower:  "Meridian Tower",
  eden_park:       "Eden Park",
  varah_swamy:     "Varah Swamy",
  sarjapur_plots:  "Sarjapur Plots",
};

function DataSourceBadge({ source }: { source: string }) {
  if (!source) return <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>—</span>;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "2px 8px",
        borderRadius: "100px",
        fontSize: "11px",
        fontWeight: 600,
        background: "var(--info-bg)",
        color: "var(--info)",
        border: "1px solid var(--info-border)",
        whiteSpace: "nowrap",
      }}
    >
      {DATA_SOURCE_LABELS[source] || source}
    </span>
  );
}

const STATUS_LABELS: Record<string, string> = {
  GOOD_LEAD_FOLLOW_UP: "Good Lead",
  DID_NOT_CONNECT:     "Not Connected",
  BAD_LEAD:            "Bad Lead",
  SALE_DONE:           "Sale Done",
};

function CrmStatusBadge({ status }: { status: string }) {
  return (
    <span className={`status-badge status-${status}`}>
      {STATUS_LABELS[status] || status || "—"}
    </span>
  );
}

function ImportStatusBadge({ imported }: { imported: boolean }) {
  return imported ? (
    <span className="status-badge import-status-imported">Imported</span>
  ) : (
    <span className="status-badge import-status-skipped">Skipped</span>
  );
}

function downloadJson(data: CrmRecord[], filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadCsv(data: CrmRecord[], filename: string) {
  const headerRow = ALL_EXPORT_COLUMNS.join(",");
  const rows = data.map((r) =>
    ALL_EXPORT_COLUMNS.map((key) => {
      // Sanitize: replace newlines → " | ", then double-quote escape
      const raw = String(r[key] ?? "");
      const sanitized = raw.replace(/\r\n|\r|\n/g, " | ");
      const escaped = sanitized.replace(/"/g, '""');
      return `"${escaped}"`;
    }).join(",")
  );
  const csv = [headerRow, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Merged row type for unified "All Records" view */
interface MergedRow {
  isImported: boolean;
  record?: CrmRecord;
  skipped?: SkippedRecord;
  displayName: string;
  displayEmail: string;
  displayPhone: string;
}

export default function ResultTable({
  records,
  skippedRecords,
  batchFailures,
  totalImported,
  totalSkipped,
  onReset,
}: ResultTableProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("all");

  const hasBatchFailures = batchFailures && batchFailures.length > 0;
  const failedRowCount   = batchFailures.reduce((s, b) => s + b.recordCount, 0);
  const totalRows        = totalImported + totalSkipped + (hasBatchFailures ? failedRowCount : 0);
  const successRate      = totalRows > 0
    ? Math.round((totalImported / totalRows) * 100)
    : 0;

  // ── Persist imported records to localStorage so Manage Leads can read them ──
  useEffect(() => {
    if (records && records.length > 0) {
      try {
        localStorage.setItem("groweasy_leads", JSON.stringify(records));
      } catch {
        // localStorage may be unavailable (e.g. private browsing)
      }
    }
  }, [records]);

  // ── Build merged row list ──
  const allRows: MergedRow[] = [
    ...records.map((r): MergedRow => ({
      isImported: true,
      record:      r,
      displayName:  r.name || "—",
      displayEmail: r.email || "—",
      displayPhone: [r.country_code, r.mobile_without_country_code]
        .filter(Boolean)
        .join(" ") || "—",
    })),
    ...skippedRecords.map((s): MergedRow => ({
      isImported: false,
      skipped:     s,
      displayName:  String(s.data?.name || s.data?.Name || s.data?.full_name || Object.values(s.data)[0] || "—"),
      displayEmail: String(s.data?.email || s.data?.Email || "—"),
      displayPhone: String(s.data?.phone || s.data?.Phone || s.data?.mobile || "—"),
    })),
  ];

  const visibleRows =
    activeTab === "all"      ? allRows :
    activeTab === "imported" ? allRows.filter((r) => r.isImported) :
                               allRows.filter((r) => !r.isImported);

  return (
    <div className="animate-fadeInUp">
      {/* ── Batch Failure Banner ── */}
      {hasBatchFailures && (
        <div
          role="alert"
          style={{
            background: "var(--error-bg)",
            border: "1px solid var(--error-border)",
            borderRadius: "var(--radius-md)",
            padding: "16px 20px",
            marginBottom: "20px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
            <span style={{ fontSize: "20px" }}>🚨</span>
            <div>
              <strong style={{ color: "var(--error)", fontSize: "14px" }}>
                AI Extraction Partially Failed
              </strong>
              <p style={{ margin: "3px 0 0", fontSize: "13px", color: "var(--text-secondary)" }}>
                {batchFailures.length} batch{batchFailures.length > 1 ? "es" : ""}
                {" "}({failedRowCount} row{failedRowCount > 1 ? "s" : ""}) could not be processed.
                These rows were <strong>not</strong> imported and are listed below.
              </p>
            </div>
          </div>
          {batchFailures.map((bf) => (
            <div
              key={bf.batchIndex}
              style={{
                background: "rgba(220,38,38,0.06)",
                borderRadius: "var(--radius-sm)",
                padding: "8px 12px",
                fontSize: "12px",
                fontFamily: "monospace",
                color: "var(--text-secondary)",
                marginTop: "6px",
              }}
            >
              <strong>Batch {bf.batchNumber}</strong> ({bf.recordCount} records): {bf.error}
            </div>
          ))}
        </div>
      )}

      {/* ── Stats ── */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon success">🔑</div>
          <div>
            <div className="stat-value success">{totalImported}</div>
            <div className="stat-label">Records Imported</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon skipped">⏭️</div>
          <div>
            <div className="stat-value skipped">{totalSkipped}</div>
            <div className="stat-label">Records Skipped</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon neutral">📋</div>
          <div>
            <div className="stat-value neutral">{totalRows}</div>
            <div className="stat-label">Total Rows</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon warning">🎯</div>
          <div>
            <div className="stat-value warning">{successRate}%</div>
            <div className="stat-label">Success Rate</div>
          </div>
        </div>
      </div>

      {/* ── Tabs + Export Buttons ── */}
      <div className="section-header">
        <div className="tab-group" role="tablist" aria-label="Filter records">
          <button
            id="tab-all"
            role="tab"
            aria-selected={activeTab === "all"}
            className={`tab-btn ${activeTab === "all" ? "active" : ""}`}
            onClick={() => setActiveTab("all")}
          >
            All Records
            <span className="tab-count">{allRows.length}</span>
          </button>
          <button
            id="tab-imported"
            role="tab"
            aria-selected={activeTab === "imported"}
            className={`tab-btn ${activeTab === "imported" ? "active" : ""}`}
            onClick={() => setActiveTab("imported")}
          >
            ✅ Imported
            <span className="tab-count">{totalImported}</span>
          </button>
          <button
            id="tab-skipped"
            role="tab"
            aria-selected={activeTab === "skipped"}
            className={`tab-btn ${activeTab === "skipped" ? "active" : ""}`}
            onClick={() => setActiveTab("skipped")}
          >
            ⚠️ Skipped
            <span className="tab-count">{totalSkipped}</span>
          </button>
        </div>

        {records.length > 0 && (
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              id="download-json-btn"
              className="download-btn"
              onClick={() => downloadJson(records, "crm_leads.json")}
              title="Export imported records as JSON"
            >
              ↓ Export JSON
            </button>
            <button
              id="download-csv-btn"
              className="download-btn"
              onClick={() => downloadCsv(records, "crm_leads.csv")}
              title="Export imported records as CSV"
            >
              ↓ Export CSV
            </button>
          </div>
        )}
      </div>

      {/* ── Skipped explanation ── */}
      {activeTab === "skipped" && totalSkipped > 0 && (
        <p
          style={{
            fontSize: "13px",
            color: "var(--text-secondary)",
            marginBottom: "12px",
            padding: "10px 14px",
            background: "var(--warning-bg)",
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--warning-border)",
          }}
        >
          ℹ️ These rows were skipped because they had{" "}
          <strong>neither a valid email nor a phone number</strong>. This is a
          data quality skip — unrelated to any AI errors.
        </p>
      )}

      {/* ── Main Table ── */}
      {visibleRows.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            {activeTab === "skipped" ? "🎉" : "😔"}
          </div>
          <h3>
            {activeTab === "skipped"
              ? "No records skipped!"
              : "No records to display"}
          </h3>
          <p>
            {activeTab === "skipped"
              ? hasBatchFailures
                ? "Some rows failed due to AI errors (see banner above). No rows were skipped for missing contact info."
                : "All rows were successfully processed."
              : hasBatchFailures
              ? "AI extraction failed. Please fix the Gemini API configuration and retry."
              : "All records were skipped or the AI could not extract valid data."}
          </p>
        </div>
      ) : activeTab === "skipped" ? (
        /* ── Skipped-only table (simplified) ── */
        <div className="table-wrapper">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th style={{ width: "44px" }}>#</th>
                  <th>Row</th>
                  <th>Reason</th>
                  <th>Raw Data (partial)</th>
                </tr>
              </thead>
              <tbody>
                {skippedRecords.map((record, idx) => (
                  <tr key={idx}>
                    <td className="row-number">{idx + 1}</td>
                    <td style={{ color: "var(--skipped)" }}>{record.row + 1}</td>
                    <td
                      className="skipped-reason"
                      style={{ maxWidth: "220px", whiteSpace: "normal", lineHeight: 1.4 }}
                    >
                      {record.reason}
                    </td>
                    <td
                      title={JSON.stringify(record.data)}
                      style={{ maxWidth: "260px" }}
                    >
                      {JSON.stringify(record.data).slice(0, 80)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ── All / Imported table ── */
        <div className="table-wrapper">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th style={{ width: "40px" }}>#</th>
                  <th style={{ minWidth: "100px" }}>Created At</th>
                  <th style={{ minWidth: "120px" }}>Name</th>
                  <th style={{ minWidth: "160px" }}>Email</th>
                  <th style={{ minWidth: "130px" }}>Phone</th>
                  <th style={{ minWidth: "120px" }}>Company</th>
                  <th>City</th>
                  <th>State</th>
                  <th>Country</th>
                  <th style={{ minWidth: "110px" }}>CRM Status</th>
                  <th style={{ minWidth: "110px" }}>Source</th>
                  <th style={{ minWidth: "100px" }}>Owner</th>
                  <th style={{ minWidth: "100px" }}>Possession</th>
                  <th style={{ minWidth: "160px" }}>Notes</th>
                  <th style={{ minWidth: "90px" }}>Import</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, idx) => {
                  const r = row.record;
                  const notePreview = r?.crm_note
                    ? r.crm_note.length > 50
                      ? r.crm_note.slice(0, 50) + "…"
                      : r.crm_note
                    : "—";
                  return (
                    <tr key={idx}>
                      <td className="row-number">{idx + 1}</td>
                      {/* Created At */}
                      <td style={{ color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                        {r?.created_at
                          ? (() => {
                              const d = new Date(r.created_at);
                              return isNaN(d.getTime())
                                ? r.created_at
                                : d.toLocaleDateString("en-IN", {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  });
                            })()
                          : "—"}
                      </td>
                      {/* Name */}
                      <td
                        style={{ color: "var(--text-primary)", fontWeight: 500 }}
                        title={row.displayName}
                      >
                        {row.displayName}
                      </td>
                      {/* Email */}
                      <td title={row.displayEmail}>{row.displayEmail}</td>
                      {/* Phone */}
                      <td>
                        {r
                          ? [r.country_code, r.mobile_without_country_code]
                              .filter(Boolean)
                              .join(" ") || "—"
                          : row.displayPhone}
                      </td>
                      {/* Company */}
                      <td title={r?.company || "—"}>{r?.company || "—"}</td>
                      {/* City */}
                      <td>{r?.city || "—"}</td>
                      {/* State */}
                      <td>{r?.state || "—"}</td>
                      {/* Country */}
                      <td>{r?.country || "—"}</td>
                      {/* CRM Status */}
                      <td>
                        {row.isImported && r ? (
                          <CrmStatusBadge status={r.crm_status} />
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>—</span>
                        )}
                      </td>
                      {/* data_source */}
                      <td>
                        {row.isImported && r ? (
                          <DataSourceBadge source={r.data_source} />
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>—</span>
                        )}
                      </td>
                      {/* lead_owner */}
                      <td
                        title={r?.lead_owner || "—"}
                        style={{ color: "var(--text-secondary)", maxWidth: "120px" }}
                      >
                        {r?.lead_owner
                          ? r.lead_owner.length > 16
                            ? r.lead_owner.slice(0, 16) + "…"
                            : r.lead_owner
                          : "—"}
                      </td>
                      {/* possession_time */}
                      <td style={{ color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                        {r?.possession_time || "—"}
                      </td>
                      {/* crm_note — truncated with full tooltip */}
                      <td
                        title={r?.crm_note || ""}
                        style={{
                          maxWidth: "200px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          color: r?.crm_note ? "var(--text-secondary)" : "var(--text-muted)",
                          fontStyle: r?.crm_note ? "normal" : "italic",
                          cursor: r?.crm_note ? "help" : "default",
                        }}
                      >
                        {notePreview}
                      </td>
                      {/* Import status */}
                      <td>
                        <ImportStatusBadge imported={row.isImported} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Import Another CSV ── */}
      <div className="import-another-bar">
        <button
          id="import-another-btn"
          className="btn btn-outline"
          onClick={onReset}
          style={{ minWidth: "220px" }}
        >
          ⬆️ Import Another CSV
        </button>
      </div>
    </div>
  );
}
