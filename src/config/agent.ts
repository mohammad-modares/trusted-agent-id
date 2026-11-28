// Trusted Agent ID — agent configuration.
//
// Fill in AGENT_BADGE (and AGENT_OWNER_ACCOUNT) after registering Atlas on
// Concordium testnet at https://agent-registry.concordium.com.
// Nothing here is a secret. Never put a seed phrase, private key, or wallet
// password in this repo.
//
// How to fill these in (see README.md "Register the agent"):
//   1. Host the Agent Card (public/agent-card.json) on GitHub Pages.
//   2. Register the agent in the registry web app (testnet) with the card URL.
//   3. The app returns a token_id and a badge (Base58Check CIS-2 token
//      address). Paste the badge below as AGENT_BADGE.
//   4. Optionally fetch the badge block:
//      GET https://agent-registry-mcp.concordium.com/v1/get-badge-JSON/{badge}
//      and paste its `extension` into public/agent-card.json, then re-host
//      and pin the new card hash on-chain with build_set_agent_uri.

/** Display name of the demo agent. */
export const AGENT_NAME = 'Atlas';

/**
 * Badge = Base58Check CIS-2 token address of the registered agent, e.g.
 * 'Mf22soLh1NuZYFgBK8iSs'. EMPTY until the user registers the agent.
 * Step 3 (Verify the agent) stays "not configured" until this is set.
 */
export const AGENT_BADGE: string = 'JyP9UGKJxvTUch4KtQtDo';

/** Token address returned alongside the badge at registration. Empty until registered. */
export const AGENT_TOKEN: string = 'JyP9UGKJxvTUch4KtQtDo';

/** Concordium testnet account that owns the agent (Base58). Empty until registered. */
export const AGENT_OWNER_ACCOUNT: string = '3Y6ujMJBsFnGCSTAQ774PFV1Pw9Am1v9PGv79VgtmKx1uzs4St';

/** Concordium testnet genesis block hash — verified live from the testnet
 * node on 28 Nov 2026. Used to build `ccd:` URIs in the Agent Card. */
export const TESTNET_GENESIS_HASH =
  '4221332d34e1694168c2a0c0b3fd0f273809612cb13d000d5c2e00e85f50f796';

/** Public testnet gRPC-web node (chain methods only, no availability guarantee). */
export const TESTNET_NODE_URL = 'https://grpc.testnet.concordium.com:20000';

/** Hosted Agent Registry MCP service (no auth, CORS open). */
export const MCP_BASE_URL = 'https://agent-registry-mcp.concordium.com';

/** Domain separator for the ZK-proof challenge (prevents replay on other apps). */
export const CONTEXT_STRING = 'TRUSTED_AGENT_ID';

/** Countries the owner must NOT reside in (ISO 3166-1 alpha-2). */
export const RESTRICTED_COUNTRIES = ['US', 'KP', 'RU'];

/**
 * A real registered agent from the official MCP docs (mainnet, token #484).
 * Used ONLY for the "try the docs' example badge" demo of the MCP calls —
 * never presented as this project's agent.
 */
export const EXAMPLE_BADGE = 'Mf22soLh1NuZYFgBK8iSs';

/** Where this app and the Agent Card are hosted (GitHub Pages). */
export const APP_URL = 'https://mohammad-modares.github.io/trusted-agent-id/';
export const AGENT_CARD_URL =
  'https://mohammad-modares.github.io/trusted-agent-id/agent-card.json';

/** CCDExplorer (testnet) — the registration transaction / token page goes here. */
export const CCD_EXPLORER_TESTNET = 'https://ccdexplorer.io/testnet';

/** Agent Registry web app (registration happens here, user-side). */
export const REGISTRY_APP_URL = 'https://agent-registry.concordium.com';
