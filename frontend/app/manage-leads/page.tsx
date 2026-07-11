"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { CrmRecord } from "@/types/crm";

// ── Helpers ──────────────────────────────────────────────────────────────────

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

// ── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<string, string> = {
  GOOD_LEAD_FOLLOW_UP: "Good Lead",
  DID_NOT_CONNECT:     "Not Dialed",
  BAD_LEAD:            "Bad Lead",
  SALE_DONE:           "Sale Done",
};

const STATUS_CLASSES: Record<string, string> = {
  GOOD_LEAD_FOLLOW_UP: "status-GOOD_LEAD_FOLLOW_UP",
  DID_NOT_CONNECT:     "status-DID_NOT_CONNECT",
  BAD_LEAD:            "status-BAD_LEAD",
  SALE_DONE:           "status-SALE_DONE",
};

/** Derive a quality score (1-10) from CRM status */
function qualityScore(status: string): number | null {
  switch (status) {
    case "SALE_DONE":           return 9;
    case "GOOD_LEAD_FOLLOW_UP": return 7;
    case "DID_NOT_CONNECT":     return 4;
    case "BAD_LEAD":            return 2;
    default:                    return null;
  }
}

function QualityBadge({ score }: { score: number | null }) {
  if (score === null)
    return <span className="quality-badge quality-none">—</span>;
  const cls =
    score >= 7 ? "quality-high" : score >= 4 ? "quality-mid" : "quality-low";
  return <span className={`quality-badge ${cls}`}>{score}</span>;
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`status-badge ${STATUS_CLASSES[status] || ""}`}>
      {STATUS_LABELS[status] || status || "—"}
    </span>
  );
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

const PAGE_SIZE = 10;

export default function ManageLeadsPage() {
  const [leads, setLeads] = useState<CrmRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  // Load leads from localStorage on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem("groweasy_leads");
      if (raw) {
        const parsed: CrmRecord[] = JSON.parse(raw);
        setLeads(parsed);
        setLastUpdated(new Date().toLocaleTimeString());
      }
    } catch {
      // ignore parse errors
    }
  }, []);

  const handleRefresh = () => {
    try {
      const raw = localStorage.getItem("groweasy_leads");
      if (raw) {
        setLeads(JSON.parse(raw));
        setLastUpdated(new Date().toLocaleTimeString());
      }
    } catch {
      // ignore
    }
  };

  // ── Derived stats ──
  const totalLeads    = leads.length;
  const hotLeads      = leads.filter((l) => l.crm_status === "GOOD_LEAD_FOLLOW_UP").length;
  const dealsClosed   = leads.filter((l) => l.crm_status === "SALE_DONE").length;
  const conversionRate =
    totalLeads > 0 ? ((dealsClosed / totalLeads) * 100).toFixed(1) : "0.0";

  // ── Filtered & searched rows ──
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return leads.filter((lead) => {
      const matchesSearch =
        !q ||
        (lead.name || "").toLowerCase().includes(q) ||
        (lead.email || "").toLowerCase().includes(q) ||
        (lead.mobile_without_country_code || "").includes(q) ||
        (lead.company || "").toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === "all" || lead.crm_status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [leads, searchQuery, statusFilter]);

  const displayedRows = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  const STATUS_FILTER_OPTIONS = [
    { value: "all", label: "All" },
    { value: "GOOD_LEAD_FOLLOW_UP", label: "Good Lead" },
    { value: "DID_NOT_CONNECT",     label: "Not Dialed" },
    { value: "SALE_DONE",           label: "Sale Done" },
    { value: "BAD_LEAD",            label: "Bad Lead" },
  ];

  // ── Empty state — no leads imported yet ──
  if (leads.length === 0) {
    return (
      <>
        <div className="page-header">
          <div className="page-header-text">
            <h1>Manage Your Leads</h1>
            <p>Monitor lead status, assign tasks, and close deals faster.</p>
          </div>
          <div className="page-header-actions">
            <button className="btn-icon" onClick={handleRefresh} title="Refresh" aria-label="Refresh leads">
              🔄
            </button>
          </div>
        </div>

        <div className="content-card animate-fadeIn">
          <div className="empty-state">
            <div className="empty-state-icon">📭</div>
            <h3>No leads imported yet</h3>
            <p>
              Import a CSV file first. After a successful AI import, your leads
              will automatically appear here for management.
            </p>
            <Link href="/" className="btn btn-success" style={{ marginTop: "20px", display: "inline-flex" }}>
              ⬆️ Go to CSV Importer
            </Link>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {/* ── Page Header ── */}
      <div className="page-header animate-fadeIn">
        <div className="page-header-text">
          <h1>Manage Your Leads</h1>
          <p>Monitor lead status, assign tasks, and close deals faster.</p>
        </div>
        <div className="page-header-actions">
          <button
            className="btn-icon"
            onClick={handleRefresh}
            title="Refresh leads"
            aria-label="Refresh leads"
          >
            🔄
          </button>
          <Link href="/" className="btn btn-success" id="manage-leads-cta-btn">
            ⬆️ Manage Leads
          </Link>
        </div>
      </div>

      {/* ── Stats Cards ── */}
      <div className="lead-stats-grid animate-fadeInUp">
        <div className="lead-stat-card">
          <div className="lead-stat-label">Total Leads</div>
          <div className="lead-stat-value">
            {totalLeads}
            <span className="lead-stat-arrow">↗</span>
          </div>
        </div>
        <div className="lead-stat-card">
          <div className="lead-stat-label">Hot Leads</div>
          <div className="lead-stat-value">{hotLeads}</div>
        </div>
        <div className="lead-stat-card">
          <div className="lead-stat-label">Deals Closed</div>
          <div className="lead-stat-value">{dealsClosed}</div>
        </div>
        <div className="lead-stat-card">
          <div className="lead-stat-label">Conversion Rate</div>
          <div className="lead-stat-value">{conversionRate}%</div>
        </div>
      </div>

      {/* ── Leads Table Card ── */}
      <div className="content-card animate-fadeInUp">
        {/* Table Header */}
        <div className="section-header" style={{ marginBottom: "14px" }}>
          <span className="section-title">
            Your Leads
            {lastUpdated && (
              <span
                className="section-badge"
                style={{ fontWeight: 400, fontStyle: "italic" }}
              >
                updated {lastUpdated}
              </span>
            )}
          </span>

          {/* Search + Status Filter */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              aria-label="Filter by status"
              style={{
                padding: "7px 10px",
                border: "1px solid var(--border-color)",
                borderRadius: "var(--radius-sm)",
                fontSize: "13px",
                fontFamily: "inherit",
                background: "var(--bg-card)",
                color: "var(--text-secondary)",
                cursor: "pointer",
                outline: "none",
              }}
            >
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Search */}
            <div style={{ display: "flex", alignItems: "center" }}>
              <div className="search-bar-wrapper">
                <span className="search-bar-icon" aria-hidden="true">🔍</span>
                <input
                  id="leads-search-input"
                  className="search-bar"
                  type="search"
                  placeholder="Enter email or phone number..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  aria-label="Search leads by name, email, or phone"
                />
              </div>
              <button
                className="search-btn"
                aria-label="Search"
                onClick={() => {}}
                style={{ borderRadius: "0 var(--radius-sm) var(--radius-sm) 0" }}
              >
                🔍
              </button>
            </div>
          </div>
        </div>

        {/* Table */}
        {displayedRows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">🔍</div>
            <h3>No leads match your search</h3>
            <p>Try a different name, email, or phone number.</p>
          </div>
        ) : (
          <div className="table-wrapper">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                  <th style={{ width: "44px" }}>#</th>
                    <th style={{ minWidth: "120px" }}>Lead Name</th>
                    <th style={{ minWidth: "160px" }}>Email</th>
                    <th style={{ minWidth: "120px" }}>Contact</th>
                    <th style={{ minWidth: "100px" }}>Date Created</th>
                    <th style={{ minWidth: "110px" }}>Company</th>
                    <th style={{ minWidth: "110px" }}>Status</th>
                    <th style={{ minWidth: "110px" }}>Source</th>
                    <th style={{ minWidth: "100px" }}>Possession</th>
                    <th style={{ width: "60px" }}>Quality</th>
                    <th style={{ minWidth: "180px" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedRows.map((lead, idx) => {
                    const phone = [
                      lead.country_code,
                      lead.mobile_without_country_code,
                    ]
                      .filter(Boolean)
                      .join("");

                    const score = qualityScore(lead.crm_status);
                    const isCallable =
                      lead.crm_status === "GOOD_LEAD_FOLLOW_UP" ||
                      lead.crm_status === "DID_NOT_CONNECT";

                    return (
                      <tr key={idx}>
                        <td className="row-number">{idx + 1}</td>

                        {/* Lead Name */}
                        <td
                          style={{ fontWeight: 500, color: "var(--text-primary)" }}
                          title={lead.name || "—"}
                        >
                          {lead.name || "—"}
                        </td>

                        {/* Email */}
                        <td title={lead.email || "—"}>
                          {lead.email ? (
                            <a
                              href={`mailto:${lead.email}`}
                              style={{ color: "var(--accent)", textDecoration: "none" }}
                            >
                              {lead.email.length > 22
                                ? lead.email.slice(0, 22) + "…"
                                : lead.email}
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>

                        {/* Contact */}
                        <td>{phone || "—"}</td>

                        {/* Date Created */}
                        <td style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                          {formatDate(lead.created_at)}
                        </td>

                        {/* Company */}
                        <td title={lead.company || "—"}>{lead.company || "—"}</td>

                        {/* Status */}
                        <td>
                          <StatusBadge status={lead.crm_status} />
                        </td>

                        {/* data_source */}
                        <td>
                          <DataSourceBadge source={lead.data_source} />
                        </td>

                        {/* possession_time */}
                        <td
                          style={{
                            color: lead.possession_time ? "var(--text-secondary)" : "var(--text-muted)",
                            fontStyle: lead.possession_time ? "normal" : "italic",
                            whiteSpace: "nowrap",
                            fontSize: "12.5px",
                          }}
                          title={lead.possession_time || ""}
                        >
                          {lead.possession_time || "—"}
                        </td>

                        {/* Quality */}
                        <td>
                          <QualityBadge score={score} />
                        </td>

                        {/* Actions */}
                        <td>
                          <div className="action-btn-group">
                            <button
                              className="action-btn"
                              aria-label={`View lead ${lead.name}`}
                              title="View lead details"
                            >
                              View
                              <span className="action-btn-caret">▾</span>
                            </button>
                            <button
                              className="action-btn"
                              aria-label={`Assign lead ${lead.name}`}
                              title="Assign lead"
                            >
                              Assign
                              <span className="action-btn-caret">▾</span>
                            </button>
                            {isCallable && (
                              <button
                                className="action-btn action-btn-call"
                                aria-label={`Call ${lead.name}`}
                                title="Call lead"
                              >
                                📞 Call
                                <span className="action-btn-caret">▾</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Load More */}
        {hasMore && (
          <div className="load-more-bar">
            <button
              id="load-more-btn"
              className="btn btn-outline"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            >
              Load more
            </button>
            <p
              style={{
                fontSize: "12px",
                color: "var(--text-muted)",
                marginTop: "8px",
              }}
            >
              Showing {displayedRows.length} of {filtered.length} leads
            </p>
          </div>
        )}
      </div>
    </>
  );
}
