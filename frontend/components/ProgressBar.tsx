"use client";

import React from "react";

interface ProgressBarProps {
  batchNumber: number;
  totalBatches: number;
  processedRecords: number;
  totalRecords: number;
  message: string;
}

export default function ProgressBar({
  batchNumber,
  totalBatches,
  processedRecords,
  totalRecords,
  message,
}: ProgressBarProps) {
  const percent =
    totalRecords > 0
      ? Math.min(100, Math.round((processedRecords / totalRecords) * 100))
      : Math.min(100, Math.round((batchNumber / totalBatches) * 100));

  return (
    <div className="progress-container">
      <div className="progress-header">
        <span className="progress-label">
          Batch {batchNumber} of {totalBatches}
        </span>
        <span className="progress-percent">{percent}%</span>
      </div>
      <div className="progress-track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div
          className="progress-fill"
          style={{ width: `${Math.max(percent, 6)}%` }}
        />
      </div>
      <div className="progress-message">
        <div className="pulse-dot" />
        {message}
      </div>
    </div>
  );
}
