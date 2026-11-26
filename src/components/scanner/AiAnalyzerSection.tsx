"use client";

import React from "react";
import {
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  AlertTriangle,
  RefreshCw,
  Lock,
  Info,
  Loader2,
} from "lucide-react";
import { AiAnalysisData, AiAnalysisStatus, AiRiskLevel } from "@/types";

interface AiAnalyzerSectionProps {
  status: AiAnalysisStatus;
  analysis: AiAnalysisData | null;
  errorMessage?: string | null;
  autoAiEnabled: boolean;
  onToggleAutoAi: (enabled: boolean) => void;
  onRetry: () => void;
  onManualAnalyze: () => void;
  isSensitiveLocal: boolean;
}

const RISK_BADGE_MAP: Record<
  AiRiskLevel,
  {
    label: string;
    classes: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  LOW: {
    label: "LOW RISK",
    classes:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/80",
    icon: ShieldCheck,
  },
  MEDIUM: {
    label: "MEDIUM RISK",
    classes:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/80",
    icon: AlertTriangle,
  },
  HIGH: {
    label: "HIGH RISK",
    classes:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/80",
    icon: ShieldAlert,
  },
  UNKNOWN: {
    label: "UNKNOWN",
    classes:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    icon: ShieldQuestion,
  },
};

export const AiAnalyzerSection: React.FC<AiAnalyzerSectionProps> = ({
  status,
  analysis,
  errorMessage,
  autoAiEnabled,
  onToggleAutoAi,
  onRetry,
  onManualAnalyze,
  isSensitiveLocal,
}) => {
  const getStatusLabel = () => {
    switch (status) {
      case "waiting":
        return "Waiting for scan";
      case "detected":
        return "QR detected";
      case "analyzing":
        return "AI analyzing";
      case "completed":
        return analysis?.source === "local" ? "Local privacy analysis" : "Analysis completed";
      case "unavailable":
        return "AI analysis unavailable";
      case "disabled":
        return "Auto-analysis paused";
    }
  };

  const riskMeta = analysis ? RISK_BADGE_MAP[analysis.riskLevel] : RISK_BADGE_MAP.UNKNOWN;
  const RiskIcon = riskMeta.icon;

  return (
    <section
      aria-label="AI QR Analyzer"
      className="mt-5 rounded-2xl border border-sky-200/80 dark:border-sky-900/60 bg-gradient-to-br from-sky-50/90 via-white to-blue-50/70 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/30 p-4 sm:p-5 transition-all"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3.5 border-b border-sky-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/70">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="text-xs font-bold tracking-wider uppercase text-slate-900 dark:text-white">
              AI QR Analyzer
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
              status === "analyzing"
                ? "bg-sky-100/80 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800"
                : status === "unavailable"
                ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"
                : "bg-white/90 text-slate-600 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700"
            }`}
          >
            {status === "analyzing" && <Loader2 className="w-3 h-3 animate-spin" />}
            {analysis?.source === "local" && status === "completed" && (
              <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>{getStatusLabel()}</span>
          </span>

          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoAiEnabled}
              onChange={(e) => onToggleAutoAi(e.target.checked)}
              className="sr-only peer"
            />
            <span className="relative w-7 h-4 rounded-full bg-slate-200 dark:bg-slate-700 peer-checked:bg-sky-600 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-3 after:h-3 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-3" />
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Auto AI
            </span>
          </label>
        </div>
      </div>

      {/* State: QR Detected / Analyzing */}
      {(status === "detected" || status === "analyzing") && (
        <div className="py-4 space-y-3">
          <div className="flex items-center gap-2.5 text-xs font-medium text-sky-700 dark:text-sky-300">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>
              {status === "detected"
                ? "QR detected. Preparing analysis..."
                : "Analyzing QR content and checking safety indicators..."}
            </span>
          </div>
          <div className="space-y-2 animate-pulse">
            <div className="h-3 bg-sky-100 dark:bg-slate-800 rounded w-5/6" />
            <div className="h-3 bg-sky-100/80 dark:bg-slate-800 rounded w-2/3" />
          </div>
        </div>
      )}

      {/* State: Disabled (manual option available) */}
      {status === "disabled" && (
        <div className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Automatic AI analysis is turned off. You can enable it anytime or run a one-time analysis on this scan.
          </p>
          <button
            type="button"
            onClick={onManualAnalyze}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors shrink-0 focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Analyze Now</span>
          </button>
        </div>
      )}

      {/* State: Unavailable */}
      {status === "unavailable" && (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-amber-200/80 dark:border-amber-900/70 text-xs text-slate-700 dark:text-slate-300">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1">
              <p className="font-semibold text-slate-900 dark:text-white">
                AI analysis is temporarily unavailable. You can still use the QR scanner normally.
              </p>
              {errorMessage && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {errorMessage}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-sky-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Analysis</span>
          </button>
        </div>
      )}

      {/* State: Completed */}
      {status === "completed" && analysis && (
        <div className="space-y-4 text-xs">
          {/* AI Explanation */}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400 mb-1">
              AI Explanation
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {analysis.summary}
            </p>
          </div>

          {/* Key Highlights (for long text) */}
          {analysis.highlights && analysis.highlights.length > 0 && (
            <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-sky-100 dark:border-slate-800">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Key Highlights
              </div>
              <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                {analysis.highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-relaxed">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Security Analysis & Risk Level */}
          <div className="p-3.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-sky-100 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Security Analysis
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${riskMeta.classes}`}
              >
                <RiskIcon className="w-3.5 h-3.5" />
                <span>Risk Level: {riskMeta.label}</span>
              </span>
            </div>

            {/* Indicators */}
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                Indicators
              </div>
              <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                {analysis.indicators.map((indicator, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-relaxed">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-500/80 shrink-0" />
                    <span>{indicator}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* AI Recommendation */}
          <div className="p-3.5 rounded-xl bg-sky-100/60 dark:bg-sky-950/40 border border-sky-200/70 dark:border-sky-900/60">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-800 dark:text-sky-300 mb-1">
              AI Recommendation
            </div>
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
              {analysis.recommendation}
            </p>
          </div>

          {analysis.privacyNote && (
            <div className="flex items-start gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{analysis.privacyNote}</span>
            </div>
          )}
        </div>
      )}

      {/* Privacy & Advisory Footer */}
      <div className="mt-3.5 pt-2.5 border-t border-sky-100/80 dark:border-slate-800/80 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-500" />
        <span>
          {isSensitiveLocal
            ? "Privacy protection: sensitive formats (such as Wi-Fi credentials, contacts, and personal details) are classified locally and never sent to Gemini."
            : "Privacy & safety notice: eligible decoded QR content is sent to Google Gemini for advisory analysis. Never treat AI results as a guarantee of safety."}
        </span>
      </div>
    </section>
  );
};
