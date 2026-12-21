// Minimal Server-Sent Events parser for fetch() response bodies.
//
// EventSource can't send POST bodies or Authorization headers, so the Genie chat stream is read
// with fetch + ReadableStream and parsed here. Follows the SSE wire format:
//   - events are separated by a blank line (\n\n, \r\n\r\n or \r\r)
//   - "event: <name>" sets the event type (default "message")
//   - "data: <text>" lines are joined with "\n"
//   - lines starting with ":" are comments (keep-alives) and are ignored
//   - "id:" / "retry:" are accepted and ignored

export interface SSEMessage {
  event: string;
  data: string;
}

function parseBlock(block: string): SSEMessage | null {
  let event = "message";
  const data: string[] = [];
  for (const rawLine of block.split(/\r\n|\r|\n/)) {
    if (!rawLine || rawLine.startsWith(":")) continue;
    const colon = rawLine.indexOf(":");
    const field = colon === -1 ? rawLine : rawLine.slice(0, colon);
    let value = colon === -1 ? "" : rawLine.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value || "message";
    else if (field === "data") data.push(value);
  }
  if (data.length === 0 && event === "message") return null;
  return { event, data: data.join("\n") };
}

/** Yields each complete SSE event from a byte stream as it arrives. */
export async function* readSSE(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<SSEMessage> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const boundary = /\r\n\r\n|\n\n|\r\r/;
  try {
    while (true) {
      if (signal?.aborted) return;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let match = boundary.exec(buffer);
      while (match) {
        const block = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        const msg = parseBlock(block);
        if (msg) yield msg;
        match = boundary.exec(buffer);
      }
    }
    buffer += decoder.decode();
    const tail = parseBlock(buffer);
    if (tail) yield tail;
  } finally {
    reader.releaseLock();
  }
}

/** JSON.parse that never throws; returns null for malformed payloads. */
export function safeJSON<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
