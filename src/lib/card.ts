// Agent Card — fetch the hosted card and compute its SHA-256.
//
// The card is a static file (public/agent-card.json) served by GitHub Pages
// at the exact URL that gets registered on-chain as `agent_uri`. Its SHA-256
// is the value anchored on-chain as `metadata_hash` — the registry's
// verify-agent-card check re-fetches the card and compares the two hashes.
// This module lets the app show the live hash next to the URL, so the user
// can copy the exact value for registration.

import { sha256 } from '@concordium/web-sdk';
import { bytesToHex, utf8ToBytes } from './hex';

export interface AgentCardInfo {
  /** The exact bytes served (as text). */
  text: string;
  /** SHA-256 of the served bytes, hex-encoded. */
  sha256Hex: string;
  /** URL the card was fetched from. */
  url: string;
}

export async function fetchAgentCard(): Promise<AgentCardInfo> {
  const url = `${import.meta.env.BASE_URL}agent-card.json`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Agent Card fetch failed: HTTP ${res.status} (${url})`);
  }
  const text = await res.text();
  const digest = sha256([utf8ToBytes(text)]);
  return { text, sha256Hex: bytesToHex(digest), url };
}
