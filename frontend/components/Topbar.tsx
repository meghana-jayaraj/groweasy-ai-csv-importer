"use client";

import React from "react";

export default function Topbar() {
  return (
    <header className="topbar" role="banner">
      {/* Page title */}
      <div className="topbar-title" aria-label="Current section">
        AI CSV Importer
      </div>

      {/* Right actions */}
      <div className="topbar-actions">
        <button className="topbar-help" title="Help" aria-label="Help">
          <span aria-hidden="true">❓</span>
          Help
        </button>

        <div className="topbar-divider" aria-hidden="true" />

        <button className="topbar-icon-btn" title="Notifications" aria-label="Notifications">
          🔔
        </button>

        <div className="topbar-divider" aria-hidden="true" />

        <div className="topbar-user" role="button" aria-label="User menu" tabIndex={0}>
          <div className="topbar-avatar" aria-hidden="true">SK</div>
          <div className="topbar-user-info">
            <span className="topbar-user-name">Suresh Kumar</span>
            <span className="topbar-user-role">Admin</span>
          </div>
          <span style={{ fontSize: "11px", color: "var(--text-muted)", marginLeft: "2px" }}>▾</span>
        </div>
      </div>
    </header>
  );
}
