# Trusted Agent ID — Atlas

An AI agent that proves a verified human stands behind it **before** it acts.
Built for the Concordium × Encode **"Trusted Agents"** hackathon (final submission
9 Dec 2026, 23:59 UTC).

Live app: **https://mohammad-modares.github.io/trusted-agent-id/**
Agent Card: **https://mohammad-modares.github.io/trusted-agent-id/agent-card.json**
Repo: **https://github.com/mohammad-modares/trusted-agent-id**

## The idea

AI agents are becoming economically independent — they transact, sign, and
act on their owner's behalf. But an agent with no provable human behind it is
an accountability black hole: when it does something wrong, there is nobody
to answer for it.

Atlas flips that: **it refuses to act until it can prove a verified human
stands behind it.** The gate has three checks:

1. **Prove identity** — a Concordium ID zero-knowledge proof: the owner's
   identity is age 18 or older, and not resident in a restricted country
   (US, North Korea, Russia). No personal data is revealed — only the
   statements that were proven.
2. **Prove account control** — the wallet signs a random, time-stamped
   challenge; the signature is verified against the account's on-chain
   credentials. No transaction, no fee.
3. **Verify the agent** — the hosted Agent Registry MCP service confirms
   the agent's card hash matches the on-chain `metadata_hash` and the badge
   is still valid. Raw responses are shown verbatim.

Only when all three are green does **"Run briefing"** unlock. Atlas then
fetches live BTC/ETH prices (CoinGecko), the Fear & Greed index
(alternative.me), and the latest US spot BTC ETF daily net flow (Farside),
and renders a short sourced briefing. Every run is logged with its timestamp
and check results.

## What is real vs demo

| Feature | Status |
| --- | --- |
| ZK proof request (`requestVerifiablePresentation`, `AttributeInRange` on `dob`, `AttributeNotInSet` on `countryOfResidence`) | **Real** — wallet cryptography, same call as the official tutorial |
| Frontend acceptance of the returned presentation | **Demo** — exactly as the official tutorial does. Production verifies on a backend (web3id-verifier) with challenge freshness + replay rejection |
| Signature verification (`verifyMessageSignature` vs on-chain account info) | **Real** cryptography, run in the browser (demo-grade: production moves it server-side) |
| gRPC-web to public testnet node (`grpc.testnet.concordium.com:20000`) | **Real** — live block hashes, live account info |
| Registry verification (`GET /v1/verify-agent-card/{badge}`, `GET /v1/check-badge/{badge}`) | **Real** — live MCP endpoints, raw responses shown |
| Market data (CoinGecko, alternative.me, Farside) | **Real** — live fetch; a failed source shows `--`, never an invented figure |
| The "agent" itself | **Demo** — a deterministic summary function, not an LLM and not autonomous. The demo is the gate, not a model |
| Agent registration (badge / token address) | **Not done yet** — see "After registration" below |

## Run it

```bash
npm install
npm run dev      # http://localhost:5173/trusted-agent-id/
npm run build    # TypeScript + Vite production build
```

Requirements: Node.js 20+, npm. For the live gate: a Chromium browser with the
**Concordium Wallet for Web** extension, switched to **testnet**, with a
testnet identity + account (see below). Without a wallet the app runs in
clearly-labelled **demo mode**: it reads the live testnet node, builds the
real challenge the gate would use, and can verify a registered agent through
the public MCP endpoints — nothing is faked as a pass.

## The challenge

The identity challenge is `SHA-256(recent block hash bytes || "TRUSTED_AGENT_ID")`,
using the best block minus 10 (a recent block, per the official tutorial).
The block hash makes the proof time-limited; the context string is a domain
separator so the proof cannot be replayed on another app.

## Agent Card

`public/agent-card.json` is served by GitHub Pages at the exact URL that gets
registered on-chain as `agent_uri`. Its SHA-256 is the value anchored on-chain
as `metadata_hash`. The app computes the hash live from the served card and
displays it, so the value to register is always the current one.

**After registering Atlas** (see "User-side setup"), fetch
`GET https://agent-registry-mcp.concordium.com/v1/get-badge-JSON/{badge}` and
paste the returned `extension` object into `capabilities.extensions`, add its
`registrations_entry` to `registrations`, re-host the card, and pin the new
SHA-256 on-chain with `build_set_agent_uri`. Do NOT hard-code testnet contract
indexes — only mainnet 10082/10081 are published; testnet values come from
the badge JSON.

## Honest trust limits

- **The badge proves accountability, not endorsement.** A verified human
  stands behind the agent. Concordium does not review the agent's code or
  use case — and neither does this demo.
- **The ZK proof proves one attribute, not a person.** It shows the identity
  behind an account is over 18 and not from a restricted country. It does
  not identify the person, and it does not prove the agent is honest or
  competent.
- **Frontend proof acceptance is demo-grade.** Production must verify the
  proof cryptographically on a backend (web3id-verifier), enforce challenge
  freshness, and reject replays.
- **Testnet identities are mock identities** with self-entered attributes. The
  demo proves the mechanism, not a real-world KYC check. On mainnet the same
  flow uses a regulated identity provider with passport + liveness.
- **The agent's actions are not on-chain.** The run log lives in the browser.
  A production audit trail anchors run records on-chain or in tamper-evident
  storage.

## User-side setup (after this build)

1. **Install the Concordium Wallet for Web** (Chromium extension) and switch
   it to **testnet**.
2. **Create a testnet identity** in the wallet (mock identity — self-entered
   attributes; any date of birth ≥ 18 years ago, country not US/KP/RU), then
   **create a testnet account** and get CCD from the
   [testnet faucet](https://faucet.testnet.concordium.com).
3. **Register Atlas** at https://agent-registry.concordium.com (testnet):
   agent URI = `https://mohammad-modares.github.io/trusted-agent-id/agent-card.json`,
   metadata hash = the SHA-256 shown in the app.
4. Send back the **badge address** and **token address** (from the badge JSON
   at `GET https://agent-registry-mcp.concordium.com/v1/get-badge-JSON/{badge}`).
   They go into `src/config/agent.ts` as `AGENT_BADGE` and `AGENT_TOKEN`.

## Sources (all verified live 28 Nov 2026)

- Concordium docs: "Using ID in dApps" ZK-proof tutorial, "Verifying account
  ownership" tutorial, web-sdk + browser-wallet-api-helpers reference.
- Agent Registry MCP: `https://agent-registry-mcp.concordium.com`
  (`/healthz`, `/v1/verify-agent-card/{badge}`, `/v1/check-badge/{badge}`,
  `/v1/get-badge-JSON/{badge}`) — no auth, CORS open.
- Agent Registry web app: `https://agent-registry.concordium.com`
- Concordium ID: Concordium ID / EIP-8004 identity layer.
- Market data: CoinGecko public API, alternative.me, Farside Investors.

Full verified facts: `research.md` in `~/workspace/hackathons/concordium-trusted-agent-id/`.
Design: `design.md` in the same folder.

## Licence

MIT — see `LICENSE`.
