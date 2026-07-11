"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  {
    href: "/",
    icon: "⬆️",
    label: "CSV Importer",
    id: "nav-csv-importer",
  },
  {
    href: "/manage-leads",
    icon: "👤",
    label: "Manage Leads",
    id: "nav-manage-leads",
  },
  {
    href: "#",
    icon: "🕐",
    label: "Import History",
    id: "nav-import-history",
    badge: "Soon",
  },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sidebar" role="navigation" aria-label="Main navigation">
      {/* Logo */}
      <Link href="/" className="sidebar-logo" aria-label="GrowEasy home">
        <div className="sidebar-logo-icon" aria-hidden="true">🌱</div>
        <span className="sidebar-logo-text">GrowEasy</span>
      </Link>

      {/* Nav */}
      <nav className="sidebar-nav">
        {NAV_ITEMS.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const isDisabled = item.href === "#";

          return (
            <Link
              key={item.id}
              id={item.id}
              href={isDisabled ? "/" : item.href}
              className={`sidebar-nav-item ${isActive ? "active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              onClick={isDisabled ? (e) => e.preventDefault() : undefined}
              style={isDisabled ? { opacity: 0.55, cursor: "default" } : {}}
            >
              <span className="sidebar-nav-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="sidebar-nav-label">{item.label}</span>
              {item.badge && (
                <span className="sidebar-nav-badge">{item.badge}</span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Secure & Private Card */}
      <div className="sidebar-bottom">
        <div className="sidebar-secure-card">
          <div className="sidebar-secure-icon" aria-hidden="true">🔒</div>
          <div className="sidebar-secure-title">Secure &amp; Private</div>
          <div className="sidebar-secure-desc">
            Your data is encrypted and never shared with anyone.
          </div>
          <a href="#" className="sidebar-secure-link" onClick={(e) => e.preventDefault()}>
            Learn more →
          </a>
        </div>
      </div>
    </aside>
  );
}
