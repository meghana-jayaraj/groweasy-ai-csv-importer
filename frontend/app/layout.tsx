import type { Metadata } from "next";
import "./globals.css";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";

export const metadata: Metadata = {
  title: "GrowEasy — AI-Powered CSV Importer & CRM Lead Management",
  description:
    "Upload any CSV format and let AI intelligently extract and map CRM lead fields. Manage your leads, track conversions, and close deals faster.",
  keywords: "CRM, CSV importer, lead management, AI extraction, GrowEasy",
  openGraph: {
    title: "GrowEasy CSV Importer",
    description: "AI-powered CRM lead extraction from any CSV format",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <div className="dashboard-shell">
          <Sidebar />
          <div className="dashboard-main">
            <Topbar />
            <main className="dashboard-content">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
