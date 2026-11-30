const secretShapes: RegExp[] = [
  /ya29\.[0-9A-Za-z_-]+/g,
  /EAA[0-9A-Za-z]{20,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /(access_token|refresh_token|client_secret|code)=[^&\s"']+/gi,
  /Bearer\s+[0-9A-Za-z._~+\/-]+=*/gi,
];

/** Strips credentials from any text before it is returned to a client or logged. */
export function redact(text: string): string {
  let out = text;
  for (const re of secretShapes) out = out.replace(re, m => (m.includes("=") ? m.split("=")[0] + "=[redacted]" : "[redacted]"));
  return out;
}

export function safeMessage(error: unknown): string {
  return redact(error instanceof Error ? error.message : String(error));
}
