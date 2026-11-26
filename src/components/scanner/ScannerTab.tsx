"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import { Camera, UploadCloud, Loader2, Sparkles } from "lucide-react";
import { ImageDropScanner } from "./ImageDropScanner";
import { ScanResultCard } from "./ScanResultCard";
import { ScanHistory } from "./ScanHistory";
import {
  detectQrType,
  generateLocalAnalysis,
  isSensitiveQrContent,
} from "@/utils/qr-parser";
import {
  getStoredHistory,
  addStoredHistoryItem,
  removeStoredHistoryItem,
  clearStoredHistory,
  getStoredAutoAi,
  setStoredAutoAi,
} from "@/utils/storage";
import {
  AiAnalysisData,
  AiAnalysisStatus,
  AiAnalyzeApiResponse,
  QrParseResult,
  ScanHistoryItem,
} from "@/types";

// CameraScanner dynamically loaded with ssr: false to prevent any server-side reference errors
const CameraScanner = dynamic(
  () => import("./CameraScanner").then((mod) => mod.CameraScanner),
  {
    ssr: false,
    loading: () => (
      <div className="w-full aspect-square max-h-[420px] rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
        <span className="text-xs">Initializing camera engine...</span>
      </div>
    ),
  }
);

interface ScannerTabProps {
  active: boolean;
}

export const ScannerTab: React.FC<ScannerTabProps> = ({ active }) => {
  const [scanMode, setScanMode] = useState<"camera" | "upload">("camera");
  const [currentResult, setCurrentResult] = useState<QrParseResult | null>(null);
  const [history, setHistory] = useState<ScanHistoryItem[]>([]);

  // AI QR Analyzer state
  const [autoAiEnabled, setAutoAiEnabled] = useState<boolean>(true);
  const [aiStatus, setAiStatus] = useState<AiAnalysisStatus>("waiting");
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysisData | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isSensitiveLocal, setIsSensitiveLocal] = useState<boolean>(false);

  // Deduplication cache and in-flight tracker keyed by raw QR string
  const analysisCacheRef = useRef<Map<string, AiAnalysisData>>(new Map());
  const inFlightKeyRef = useRef<string | null>(null);
  const activeScanRawRef = useRef<string | null>(null);

  useEffect(() => {
    setHistory(getStoredHistory());
    setAutoAiEnabled(getStoredAutoAi());
  }, []);

  const runAnalysis = useCallback(
    async (parsed: QrParseResult, forceRetry = false) => {
      const rawKey = parsed.raw;
      activeScanRawRef.current = rawKey;
      setAiError(null);

      // Check sensitivity and local-only classification rules
      const sensitivity = isSensitiveQrContent(parsed);
      const localOnly = sensitivity.sensitive || parsed.type === "unknown";
      setIsSensitiveLocal(localOnly);

      if (localOnly) {
        const localData = generateLocalAnalysis(parsed);
        analysisCacheRef.current.set(rawKey, localData);
        setAiAnalysis(localData);
        setAiStatus("completed");
        return;
      }

      // Serve immediately from session cache to avoid duplicate Gemini calls
      if (!forceRetry && analysisCacheRef.current.has(rawKey)) {
        const cached = analysisCacheRef.current.get(rawKey)!;
        setAiAnalysis(cached);
        setAiStatus("completed");
        return;
      }

      // Guard against duplicate in-flight calls for the same QR content
      if (!forceRetry && inFlightKeyRef.current === rawKey) {
        return;
      }

      inFlightKeyRef.current = rawKey;
      setAiAnalysis(null);
      setAiStatus("analyzing");

      try {
        const res = await fetch("/api/ai/analyze", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            content: parsed.raw,
            type: parsed.type,
          }),
        });

        const data = (await res.json()) as AiAnalyzeApiResponse;

        // Ignore stale response if user scanned another QR or reset
        if (activeScanRawRef.current !== rawKey) {
          return;
        }

        if (!res.ok || !data.success || !data.analysis) {
          setAiStatus("unavailable");
          setAiError(
            data.error ||
              "Could not complete AI analysis right now. Please try again."
          );
          return;
        }

        analysisCacheRef.current.set(rawKey, data.analysis);
        setAiAnalysis(data.analysis);
        setAiStatus("completed");
      } catch {
        if (activeScanRawRef.current !== rawKey) {
          return;
        }
        setAiStatus("unavailable");
        setAiError("Network error while contacting the AI analyzer.");
      } finally {
        if (inFlightKeyRef.current === rawKey) {
          inFlightKeyRef.current = null;
        }
      }
    },
    []
  );

  const handleParsedSelection = useCallback(
    (parsed: QrParseResult) => {
      setCurrentResult(parsed);
      activeScanRawRef.current = parsed.raw;

      const sensitivity = isSensitiveQrContent(parsed);
      const localOnly = sensitivity.sensitive || parsed.type === "unknown";
      setIsSensitiveLocal(localOnly);

      if (localOnly) {
        setAiStatus("detected");
        void runAnalysis(parsed);
        return;
      }

      if (analysisCacheRef.current.has(parsed.raw)) {
        setAiAnalysis(analysisCacheRef.current.get(parsed.raw)!);
        setAiStatus("completed");
        setAiError(null);
        return;
      }

      if (autoAiEnabled) {
        setAiStatus("detected");
        void runAnalysis(parsed);
      } else {
        setAiAnalysis(null);
        setAiError(null);
        setAiStatus("disabled");
      }
    },
    [autoAiEnabled, runAnalysis]
  );

  const handleScanSuccess = (rawText: string) => {
    if (!rawText) return;
    const parsed = detectQrType(rawText);
    handleParsedSelection(parsed);

    const updated = addStoredHistoryItem({
      text: parsed.raw,
      type: parsed.type,
    });
    setHistory(updated);
  };

  const handleHistorySelect = (item: ScanHistoryItem) => {
    const parsed = detectQrType(item.text);
    handleParsedSelection(parsed);
  };

  const handleHistoryDelete = (id: string) => {
    const updated = removeStoredHistoryItem(id);
    setHistory(updated);
  };

  const handleClearHistory = () => {
    clearStoredHistory();
    setHistory([]);
  };

  const handleScanAgain = () => {
    activeScanRawRef.current = null;
    setCurrentResult(null);
    setAiAnalysis(null);
    setAiError(null);
    setIsSensitiveLocal(false);
    setAiStatus("waiting");
  };

  const handleToggleAutoAi = (enabled: boolean) => {
    setAutoAiEnabled(enabled);
    setStoredAutoAi(enabled);

    if (enabled && currentResult && aiStatus === "disabled") {
      void runAnalysis(currentResult);
    }
  };

  const handleRetryAi = () => {
    if (!currentResult) return;
    void runAnalysis(currentResult, true);
  };

  const handleManualAnalyze = () => {
    if (!currentResult) return;
    void runAnalysis(currentResult, true);
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6">
      {/* If there is a current scan result, prominently display it */}
      {currentResult ? (
        <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200">
          <ScanResultCard
            result={currentResult}
            onScanAgain={handleScanAgain}
            aiStatus={aiStatus}
            aiAnalysis={aiAnalysis}
            aiError={aiError}
            autoAiEnabled={autoAiEnabled}
            onToggleAutoAi={handleToggleAutoAi}
            onRetryAi={handleRetryAi}
            onManualAnalyze={handleManualAnalyze}
            isSensitiveLocal={isSensitiveLocal}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Sub-tab Mode Switcher: Camera vs Image File */}
          <div className="flex p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/60 dark:border-slate-700/60 max-w-xs mx-auto">
            <button
              onClick={() => setScanMode("camera")}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                scanMode === "camera"
                  ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Camera</span>
            </button>
            <button
              onClick={() => setScanMode("upload")}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                scanMode === "upload"
                  ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload Image</span>
            </button>
          </div>

          {/* Mode View: Camera or Upload */}
          {scanMode === "camera" ? (
            <CameraScanner onScanSuccess={handleScanSuccess} active={active && !currentResult} />
          ) : (
            <ImageDropScanner onScanSuccess={handleScanSuccess} />
          )}

          {/* Subtle AI QR Analyzer Readiness & Auto-Analyze Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-50/80 to-white dark:from-slate-900 dark:to-sky-950/20 border border-sky-200/70 dark:border-slate-800 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  AI QR Analyzer:
                </span>{" "}
                Waiting for scan
              </span>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoAiEnabled}
                onChange={(e) => handleToggleAutoAi(e.target.checked)}
                className="sr-only peer"
              />
              <span className="relative w-7 h-4 rounded-full bg-slate-200 dark:bg-slate-700 peer-checked:bg-sky-600 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-3 after:h-3 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-3" />
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Auto-analyze scans
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Recent Scans History Drawer */}
      <ScanHistory
        items={history}
        onSelectItem={handleHistorySelect}
        onDeleteItem={handleHistoryDelete}
        onClearHistory={handleClearHistory}
      />
    </div>
  );
};
