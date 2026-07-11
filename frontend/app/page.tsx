"use client";

import React, { useState, useCallback } from "react";
import UploadZone from "@/components/UploadZone";
import PreviewTable from "@/components/PreviewTable";
import ResultTable from "@/components/ResultTable";
import ProgressBar from "@/components/ProgressBar";
import {
  ImportResult,
  PreviewResult,
  ProgressUpdate,
} from "@/types/crm";

type Step = "upload" | "preview" | "result";

const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5000";

const STEPS = [
  { id: "upload",   label: "Upload CSV",  num: 1 },
  { id: "preview",  label: "Preview",     num: 2 },
  { id: "result",   label: "AI Import",   num: 3 },
];

export default function HomePage() {
  // ── State ──
  const [currentStep, setCurrentStep] = useState<Step>("upload");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<PreviewResult | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);

  // ── Helpers ──
  const resetState = useCallback(() => {
    setCurrentStep("upload");
    setSelectedFile(null);
    setPreviewData(null);
    setImportResult(null);
    setIsLoading(false);
    setError(null);
    setProgress(null);
  }, []);

  // ── Step 1: File selected → parse CSV for preview ──
  const handleFileSelect = useCallback(async (file: File) => {
    setSelectedFile(file);
    setError(null);
    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`${BACKEND_URL}/api/preview`, {
        method: "POST",
        body: formData,
      });

      const data: PreviewResult = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(
          (data as unknown as { error: string }).error ||
            "Failed to parse CSV file."
        );
      }

      setPreviewData(data);
      setCurrentStep("preview");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ── Step 2: Confirm Import → call AI backend ──
  const handleConfirmImport = useCallback(async () => {
    if (!selectedFile) return;

    setIsLoading(true);
    setError(null);
    setProgress({
      batchNumber: 1,
      totalBatches: 1,
      processedRecords: 0,
      totalRecords: previewData?.totalRows || 0,
      message: "Sending data to AI...",
    });

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const batchCount = Math.max(1, Math.ceil((previewData?.totalRows || 1) / 10));
      let simulatedBatch = 1;
      const progressInterval = setInterval(() => {
        if (simulatedBatch < batchCount) {
          simulatedBatch++;
          setProgress({
            batchNumber: simulatedBatch,
            totalBatches: batchCount,
            processedRecords: (simulatedBatch - 1) * 10,
            totalRecords: previewData?.totalRows || 0,
            message: `Processing batch ${simulatedBatch} of ${batchCount}...`,
          });
        }
      }, 3000);

      const res = await fetch(`${BACKEND_URL}/api/import`, {
        method: "POST",
        body: formData,
      });

      clearInterval(progressInterval);
      const data: ImportResult = await res.json();

      if (!res.ok || !data.success) {
        const errMsg =
          data.message ||
          (data as unknown as { error: string }).error ||
          "AI import failed. Please check backend logs.";
        throw new Error(errMsg);
      }

      setImportResult(data);
      setCurrentStep("result");
      setProgress(null);
    } catch (err) {
      setError((err as Error).message);
      setProgress(null);
    } finally {
      setIsLoading(false);
    }
  }, [selectedFile, previewData]);

  // ── Step status helper ──
  const getStepStatus = (stepId: string): "active" | "completed" | "pending" => {
    const order = ["upload", "preview", "result"];
    const currentIdx = order.indexOf(currentStep);
    const stepIdx = order.indexOf(stepId);
    if (stepIdx === currentIdx) return "active";
    if (stepIdx < currentIdx) return "completed";
    return "pending";
  };

  // Derive display values
  const displayRecords    = importResult?.parsedRecords ?? importResult?.records ?? [];
  const displaySkipped    = importResult?.skippedRecords ?? [];
  const displayImported   = importResult?.summary?.imported ?? importResult?.totalImported ?? 0;
  const displaySkippedCnt = importResult?.summary?.skipped ?? importResult?.totalSkipped ?? 0;
  const displayBatchFails = importResult?.batchFailures ?? [];

  return (
    <>
      {/* ── Hero Card ── */}
      <div className="hero-card animate-fadeIn">
        <div className="hero-card-content">
          <h1>AI-Powered CSV Importer</h1>
          <p>
            Upload any CSV format — Facebook Ads, Google Ads, real estate
            exports, or any custom format. Our AI maps and extracts CRM lead
            fields automatically.
          </p>

          {/* Step Pills */}
          <div className="step-pills" role="navigation" aria-label="Import steps">
            {STEPS.map((step, idx) => {
              const status = getStepStatus(step.id);
              return (
                <div className="step-pill-item" key={step.id}>
                  {idx > 0 && (
                    <div
                      className={`step-pill-connector ${
                        getStepStatus(STEPS[idx - 1].id) === "completed"
                          ? "completed"
                          : ""
                      }`}
                    />
                  )}
                  <div className={`step-pill ${status}`}>
                    <div className="step-pill-num">
                      {status === "completed" ? "✓" : step.num}
                    </div>
                    <span className="step-pill-label">{step.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Illustration */}
        <div className="hero-illustration" aria-hidden="true">
          <div className="hero-illustration-bg" />
          <div className="hero-icon-cluster">
            <div className="hero-icon hero-icon-csv">📄</div>
            <div className="hero-icon hero-icon-ai">🧠</div>
            <div className="hero-icon hero-icon-chart">📊</div>
          </div>
        </div>
      </div>

      {/* ── Error Banner ── */}
      {error && (
        <div className="error-banner animate-fadeIn" role="alert">
          <span className="error-icon">⚠️</span>
          <div style={{ flex: 1 }}>
            <strong>Import Failed</strong>
            <br />
            {error}
            {error.toLowerCase().includes("ai") && (
              <p style={{ marginTop: "5px", fontSize: "12.5px", opacity: 0.85 }}>
                💡 This is likely a Gemini API configuration issue. Check that
                your <code>GEMINI_API_KEY</code> is valid and the model is
                accessible.
              </p>
            )}
          </div>
          <button
            style={{
              marginLeft: "auto",
              background: "none",
              border: "none",
              color: "var(--error)",
              cursor: "pointer",
              fontSize: "18px",
              flexShrink: 0,
            }}
            onClick={() => setError(null)}
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      {/* ── Step 1: Upload ── */}
      {currentStep === "upload" && (
        <div className="content-card animate-fadeInUp">
          <div className="step-section-header">
            <h2>Step 1 — Upload Your CSV</h2>
            <p>
              Upload any CSV file — Facebook Ads, Google Ads, real estate
              exports, or any custom format.
            </p>
          </div>

          <UploadZone
            onFileSelect={handleFileSelect}
            selectedFile={selectedFile}
            onRemoveFile={resetState}
          />

          {isLoading && (
            <div
              style={{
                textAlign: "center",
                padding: "20px",
                color: "var(--text-secondary)",
              }}
            >
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <div
                  style={{
                    width: "18px",
                    height: "18px",
                    border: "2px solid var(--border-color)",
                    borderTopColor: "var(--accent)",
                    borderRadius: "50%",
                    animation: "spin 0.8s linear infinite",
                  }}
                />
                Parsing CSV...
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Step 2: Preview ── */}
      {currentStep === "preview" && previewData && (
        <div className="content-card animate-fadeInUp">
          <div className="step-section-header">
            <h2>Step 2 — Preview Uploaded Data</h2>
            <p>Review your data before AI processing. No AI has run yet.</p>
          </div>

          <PreviewTable
            headers={previewData.headers}
            records={previewData.records}
            totalRows={previewData.totalRows}
          />

          <div className="action-bar">
            <div className="action-bar-left">
              <button
                id="back-btn"
                className="btn btn-outline"
                onClick={resetState}
              >
                ← Back
              </button>
              <span className="action-bar-info">
                <strong>{previewData.totalRows}</strong> rows ready for AI
                processing
              </span>
            </div>
            <button
              id="confirm-import-btn"
              className="btn btn-success btn-lg"
              onClick={handleConfirmImport}
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <div
                    style={{
                      width: "15px",
                      height: "15px",
                      border: "2px solid rgba(255,255,255,0.4)",
                      borderTopColor: "white",
                      borderRadius: "50%",
                      animation: "spin 0.8s linear infinite",
                    }}
                  />
                  Processing...
                </>
              ) : (
                <>Confirm</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ── Step 3: Result ── */}
      {currentStep === "result" && importResult && (
        <div className="content-card animate-fadeInUp">
          {/* Import Summary Header */}
          <div className="content-card-header">
            <div className="content-card-header-icon">✅</div>
            <div>
              <div className="content-card-title">Import Summary</div>
              <div className="content-card-subtitle">
                AI has intelligently processed your CSV file and extracted the
                following information.
              </div>
            </div>
          </div>

          <ResultTable
            records={displayRecords}
            skippedRecords={displaySkipped}
            batchFailures={displayBatchFails}
            totalImported={displayImported}
            totalSkipped={displaySkippedCnt}
            onReset={resetState}
          />
        </div>
      )}

      {/* ── Loading Overlay ── */}
      {isLoading && progress && (
        <div className="loading-overlay animate-fadeIn">
          <div className="loading-card">
            <div className="loading-spinner" />
            <div className="loading-title">AI is processing your CSV</div>
            <div className="loading-subtitle">
              Gemini AI is intelligently mapping your data to CRM fields. This
              may take a moment for large files.
            </div>
            <ProgressBar
              batchNumber={progress.batchNumber}
              totalBatches={progress.totalBatches}
              processedRecords={progress.processedRecords}
              totalRecords={progress.totalRecords}
              message={progress.message}
            />
          </div>
        </div>
      )}
    </>
  );
}
