"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Info, Trash2, X, XCircle } from "lucide-react";
import { useWorkspace } from "@/lib/simulator-store";
import type { LogEntry } from "@/types/components";

const TONE: Record<string, string> = {
  info: "text-muted",
  success: "text-ok",
  warn: "text-warn",
  error: "text-err",
};

export function LogPanel() {
  const { state, dispatch } = useWorkspace();

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <span className="section-title">Simulation log</span>
        <button className="btn-icon" onClick={() => dispatch({ type: "clearLogs" })} title="Clear log">
          <Trash2 size={13} />
        </button>
      </div>
      <div className="mono flex-1 overflow-y-auto px-3 py-2 text-[10.5px] leading-relaxed">
        {state.logs.length === 0 && <p className="text-muted">No entries yet.</p>}
        {[...state.logs].reverse().map((entry) => (
          <div key={entry.id} className="flex gap-2 py-0.5">
            <span className="shrink-0 text-muted/60">
              {new Date(entry.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
            <span className={TONE[entry.level]}>{entry.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Toast stack.
 *
 * Rules:
 *  - one toast per message: a repeated message replaces the old one instead of
 *    stacking a duplicate;
 *  - each kind has its own lifetime (errors stay longer);
 *  - the stack is capped at three so the workbench stays clear;
 *  - every toast can be closed by hand, and the timer expires it even if the
 *    user does not touch it.
 */
const LIFETIME_MS: Record<LogEntry["level"], number> = {
  info: 3200,
  success: 3200,
  warn: 5200,
  error: 7000,
};

const MAX_TOASTS = 3;

interface Toast extends LogEntry {
  expiresAt: number;
}

function ToastIcon({ level }: { level: LogEntry["level"] }) {
  if (level === "success") return <CheckCircle2 size={13} className="text-ok" />;
  if (level === "warn") return <AlertTriangle size={13} className="text-warn" />;
  if (level === "error") return <XCircle size={13} className="text-err" />;
  return <Info size={13} className="text-rf" />;
}

export function LogToasts() {
  const { state } = useWorkspace();
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const lastId = React.useRef<string | null>(null);
  const mounted = React.useRef(false);

  // The boot log describes the past, so it must not pop up as a toast.
  React.useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    lastId.current = state.logs[state.logs.length - 1]?.id ?? null;
  }, [state.logs]);

  React.useEffect(() => {
    const entry = state.logs[state.logs.length - 1];
    if (!entry || entry.id === lastId.current) return;
    lastId.current = entry.id;
    setToasts((current) => {
      const withoutDuplicate = current.filter((item) => item.message !== entry.message);
      return [...withoutDuplicate, { ...entry, expiresAt: Date.now() + LIFETIME_MS[entry.level] }].slice(-MAX_TOASTS);
    });
  }, [state.logs]);

  React.useEffect(() => {
    if (toasts.length === 0) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setToasts((current) => (current.some((item) => item.expiresAt <= now)
        ? current.filter((item) => item.expiresAt > now)
        : current));
    }, 250);
    return () => window.clearInterval(id);
  }, [toasts.length]);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none absolute bottom-4 right-4 z-[70] flex w-80 flex-col gap-1.5">
      {toasts.map((entry) => (
        <div
          key={entry.id}
          role="status"
          className={`pointer-events-auto flex items-start gap-2 rounded-md border bg-panel/95 px-2.5 py-2 text-[11.5px] shadow-lg backdrop-blur ${
            entry.level === "error"
              ? "border-err/50"
              : entry.level === "warn"
                ? "border-warn/50"
                : entry.level === "success"
                  ? "border-ok/50"
                  : "border-line"
          }`}
        >
          <span className="mt-0.5 shrink-0">
            <ToastIcon level={entry.level} />
          </span>
          <span className={`min-w-0 flex-1 leading-snug ${TONE[entry.level] === "text-muted" ? "text-ink" : TONE[entry.level]}`}>
            {entry.message}
          </span>
          <button
            className="mt-0.5 shrink-0 text-muted hover:text-ink"
            aria-label="Close notification"
            onClick={() => setToasts((current) => current.filter((item) => item.id !== entry.id))}
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
