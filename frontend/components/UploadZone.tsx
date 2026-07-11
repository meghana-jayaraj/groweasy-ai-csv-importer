"use client";

import React, { useCallback, useRef, useState } from "react";

interface UploadZoneProps {
  onFileSelect: (file: File) => void;
  selectedFile: File | null;
  onRemoveFile: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UploadZone({
  onFileSelect,
  selectedFile,
  onRemoveFile,
}: UploadZoneProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateFile = (file: File): string | null => {
    if (!file.name.endsWith(".csv") && file.type !== "text/csv") {
      return "Only CSV files are allowed.";
    }
    if (file.size > 10 * 1024 * 1024) {
      return "File size must be under 10MB.";
    }
    return null;
  };

  const handleFile = useCallback(
    (file: File) => {
      const err = validateFile(file);
      if (err) {
        setError(err);
        return;
      }
      setError(null);
      onFileSelect(file);
    },
    [onFileSelect]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => setIsDragOver(false);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div>
      {!selectedFile ? (
        <div
          id="upload-dropzone"
          className={`upload-zone ${isDragOver ? "drag-over" : ""}`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-label="Upload CSV file — click or drag and drop"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ")
              fileInputRef.current?.click();
          }}
        >
          <div className="upload-icon">
            {isDragOver ? "📂" : "📁"}
          </div>
          <h3>{isDragOver ? "Drop it here!" : "Drop your CSV file here"}</h3>
          <p>or click to browse your files</p>

          <button
            id="browse-files-btn"
            className="browse-btn"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
          >
            <span>📂</span>
            Browse Files
          </button>

          <div className="file-types">
            <span className="file-type-badge">.csv</span>
            <span style={{ color: "var(--text-muted)" }}>•</span>
            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              Max 10 MB
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            onChange={handleInputChange}
            id="csv-file-input"
          />
        </div>
      ) : (
        <div className="file-selected animate-fadeInUp">
          <div className="file-icon-wrapper">📄</div>
          <div className="file-info">
            <div className="file-name">{selectedFile.name}</div>
            <div className="file-meta">
              {formatFileSize(selectedFile.size)} • CSV File • Ready to preview
            </div>
          </div>
          <button
            id="remove-file-btn"
            className="remove-file-btn"
            onClick={onRemoveFile}
            aria-label="Remove file"
            title="Remove file"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div
          className="error-banner animate-fadeIn"
          style={{ marginTop: "14px", marginBottom: "0" }}
          role="alert"
        >
          <span className="error-icon">⚠️</span>
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
