import { useState } from "react";
import { api, errorMessage } from "../api";
import { CopyButton } from "./CopyButton";

function configFor(token: string): string {
  const origin = window.location.origin;
  return JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          command: "npx",
          args: ["-y", "mcp-remote", `${origin}/mcp`, "--header", `Authorization: Bearer ${token}`],
        },
      },
    },
    null,
    2,
  );
}

export function ConnectCard() {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      setToken((await api.mcpToken()).token);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const masked = token ? (reveal ? token : `${token.slice(0, 10)}••••••••${token.slice(-6)}`) : "";

  return (
    <section className="card connect-card" aria-labelledby="connect-title">
      <div className="card-eyebrow">🤖 MCP</div>
      <h2 id="connect-title">Connect an AI assistant</h2>
      <p className="muted small">
        Order from Claude Desktop, Cursor or any MCP client with the same guardrails. Your server URL:
      </p>
      <div className="code-line">
        <code>{window.location.origin}/mcp</code>
        <CopyButton text={`${window.location.origin}/mcp`} />
      </div>

      {!token ? (
        <button type="button" className="btn btn-outline btn-block btn-sm" onClick={generate} disabled={busy}>
          {busy && <span className="spinner spinner-dark" aria-hidden="true" />} Generate access token
        </button>
      ) : (
        <>
          <div className="field-label small">Access token <span className="muted">(valid 60 days, keep it secret)</span></div>
          <div className="code-line">
            <code className="token">{masked}</code>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReveal((r) => !r)} aria-pressed={reveal}>
              {reveal ? "Hide" : "Show"}
            </button>
            <CopyButton text={token} />
          </div>
          <div className="field-label small">
            Claude Desktop config <span className="muted">(claude_desktop_config.json)</span>
          </div>
          <div className="code-block">
            <pre>{reveal ? configFor(token) : configFor(`${token.slice(0, 10)}…`)}</pre>
            <CopyButton text={configFor(token)} label="Copy config" className="code-copy" />
          </div>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
