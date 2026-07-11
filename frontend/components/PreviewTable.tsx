"use client";

import React from "react";

interface PreviewTableProps {
  headers: string[];
  records: Record<string, string>[];
  totalRows: number;
}

export default function PreviewTable({
  headers,
  records,
  totalRows,
}: PreviewTableProps) {
  if (headers.length === 0 || records.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">📋</div>
        <h3>No data to preview</h3>
        <p>Upload a CSV file to see a preview here.</p>
      </div>
    );
  }

  return (
    <div className="animate-fadeInUp">
      <div className="section-header">
        <span className="section-title">
          📊 CSV Preview
          <span className="section-badge">{totalRows} rows</span>
        </span>
        <span style={{ fontSize: "13px", color: "var(--text-muted)" }}>
          {headers.length} columns detected
        </span>
      </div>

      <div className="table-wrapper">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th style={{ width: "48px" }}>#</th>
                {headers.map((header) => (
                  <th key={header} title={header}>
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {records.map((record, idx) => (
                <tr key={idx}>
                  <td className="row-number">{idx + 1}</td>
                  {headers.map((header) => (
                    <td key={header} title={record[header] || "—"}>
                      {record[header] || (
                        <span
                          style={{
                            color: "var(--text-muted)",
                            fontStyle: "italic",
                          }}
                        >
                          —
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {totalRows > records.length && (
        <p
          style={{
            textAlign: "center",
            marginTop: "10px",
            fontSize: "12.5px",
            color: "var(--text-muted)",
          }}
        >
          Showing {records.length} of {totalRows} rows
        </p>
      )}
    </div>
  );
}
