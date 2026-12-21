import { useId, useState } from "react";
import { errorCodeOf } from "../hooks/useGenie";
import { seconds, toolLabel } from "../format";
import type { ToolCallState } from "../types";

const ICON: Record<ToolCallState["status"], string> = { running: "", ok: "✓", blocked: "🛡", failed: "✕" };

function pretty(v: unknown): string {
  if (v === undefined) return "";
  if (typeof v === "string") {
    try {
      return JSON.stringify(JSON.parse(v), null, 2);
    } catch {
      return v;
    }
  }
  return JSON.stringify(v, null, 2);
}

export function ToolChip({ tool }: { tool: ToolCallState }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const code = tool.status === "blocked" || tool.status === "failed" ? errorCodeOf(tool.error, tool.summary) : null;
  const args = pretty(tool.arguments);
  const output = tool.error !== undefined && tool.error !== null ? pretty(tool.error) : pretty(tool.result);

  return (
    <div className={`tool tool-${tool.status}`}>
      <button type="button" className="tool-head" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panelId}>
        <span className="tool-icon" aria-hidden="true">
          {tool.status === "running" ? <span className="spinner spinner-sm spinner-dark" /> : ICON[tool.status]}
        </span>
        <span className="tool-name">🔧 {tool.name}</span>
        {tool.status === "blocked" && <span className="tool-badge">guardrail blocked</span>}
        {tool.status === "failed" && code && <span className="tool-badge">{code.toLowerCase().replace(/_/g, " ")}</span>}
        {tool.summary && <span className="tool-summary">{tool.summary}</span>}
        {tool.status === "running" && <span className="tool-summary muted">running {toolLabel(tool.name)}…</span>}
        {tool.durationMs !== undefined && <span className="tool-time">{seconds(tool.durationMs)}</span>}
        <span className={`chev ${open ? "is-open" : ""}`} aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="tool-body" id={panelId}>
          <div className="tool-sec">Arguments</div>
          <pre>{args || "{}"}</pre>
          {output && (
            <>
              <div className="tool-sec">{tool.error ? "Error" : "Result"}</div>
              <pre>{output}</pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}
