// Agent Registry MCP service — verification calls.
//
// Hosted at https://agent-registry-mcp.concordium.com, no auth, CORS open.
// Verified live 28 Nov 2026 (healthz {"ok":true}, OpenAPI lists both routes):
//   GET /v1/verify-agent-card/{badge} — card SHA-256 vs on-chain metadata_hash
//   GET /v1/check-badge/{badge}       — on-chain record, card hash, badge block
// Both doors return the same JSON as their MCP twins. Errors are JSON
// { "error", "message" } (400 malformed id, 404 no agent, 409 revoked, 429
// rate-limited). The app always shows the raw response, so a verdict is
// never hidden behind a summary.

import { MCP_BASE_URL } from '../config/agent';

export interface RegistryCall {
  /** The endpoint that was called. */
  url: string;
  /** HTTP status. */
  status: number;
  /** Parsed JSON body (or { error } when the body is not JSON). */
  body: unknown;
  /** Raw response text, for display. */
  raw: string;
}

async function getJson(path: string): Promise<RegistryCall> {
  const url = `${MCP_BASE_URL}${path}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  const raw = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(raw) as unknown;
  } catch {
    body = { error: 'non-json-response', body: raw.slice(0, 500) };
  }
  return { url, status: res.status, body, raw };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** GET /v1/verify-agent-card/{badge} — `match` true/false, null when either side is missing. */
export async function fetchVerifyAgentCard(badge: string): Promise<RegistryCall> {
  return getJson(`/v1/verify-agent-card/${encodeURIComponent(badge)}`);
}

/** GET /v1/check-badge/{badge} — full badge verdict. */
export async function fetchCheckBadge(badge: string): Promise<RegistryCall> {
  return getJson(`/v1/check-badge/${encodeURIComponent(badge)}`);
}

/** Conservative verdict for a verify-agent-card response. */
export function verifyCardPassed(call: RegistryCall): boolean {
  if (call.status !== 200 || !isRecord(call.body)) return false;
  return call.body['match'] === true;
}

/**
 * Conservative verdict for a check-badge response: HTTP 200, no error field,
 * no explicit `badge_valid: false`, and no issue with severity "error".
 * `issues` may contain warnings (e.g. a legacy badge embedding or an
 * optional field omitted) — those do not fail the badge. The exact field set
 * is taken from the live responses — the raw JSON is always shown next to
 * the verdict, so nothing is hidden.
 */
export function checkBadgePassed(call: RegistryCall): boolean {
  if (call.status !== 200 || !isRecord(call.body)) return false;
  if (typeof call.body['error'] === 'string') return false;
  if (call.body['badge_valid'] === false) return false;
  const issues = call.body['issues'];
  if (Array.isArray(issues)) {
    const errors = issues.filter(
      (i) => isRecord(i) && (i['severity'] === 'error' || i['severity'] === 'critical'),
    );
    if (errors.length > 0) return false;
  }
  return true;
}
