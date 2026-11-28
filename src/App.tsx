// Trusted Agent ID — Atlas: an AI agent that proves a verified human stands
// behind it before it acts.
//
// The identity gate (design.md):
//   1. Prove identity — Concordium ID zero-knowledge proof (age ≥ 18, not
//      resident in a restricted country). No personal data is shown — only
//      which statements were proven.
//   2. Prove account control — the wallet signs a random challenge; the
//      signature is verified against on-chain account info. No transaction.
//   3. Verify the agent — the hosted Agent Registry MCP endpoints confirm
//      the agent's card hash and badge. Raw responses are shown.
// Only when all three are green does "Run briefing" unlock. If any check
// fails, Atlas refuses and says exactly which check failed.
//
// What is real vs demo here (see README.md):
// - The ZK proof itself is real wallet cryptography. Accepting the returned
//   presentation in the frontend is DEMO verification — the official tutorial
//   does exactly this, and production must verify on a backend
//   (web3id-verifier). The UI labels it "demo verification".
// - The signature check is real cryptography against on-chain account info,
//   run in the browser instead of a backend (demo-grade for the same reason).
// - Without a wallet the app runs in clearly-labelled DEMO MODE: steps show
//   what they would do and the live challenge the testnet node would use —
//   nothing is faked as a pass.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { WalletApi } from '@concordium/browser-wallet-api-helpers';
import type { AccountTransactionSignature } from '@concordium/web-sdk';
import {
  AGENT_BADGE,
  AGENT_CARD_URL,
  AGENT_NAME,
  AGENT_OWNER_ACCOUNT,
  APP_URL,
  CCD_EXPLORER_TESTNET,
  EXAMPLE_BADGE,
  REGISTRY_APP_URL,
  TESTNET_NODE_URL,
} from './config/agent';
import {
  buildChallenge,
  buildCredentialStatement,
  buildZkStatements,
  getAccountInfo,
  getGrpcClient,
  getRecentBlock,
  verifyChallengeSignature,
} from './lib/concordium';
import { connectWallet, getSelectedAccount, getWalletProvider } from './lib/wallet';
import {
  checkBadgePassed,
  fetchCheckBadge,
  fetchVerifyAgentCard,
  verifyCardPassed,
  type RegistryCall,
} from './lib/registry';
import {
  buildBriefingText,
  fetchBriefingData,
  type BriefingData,
} from './lib/briefing';
import { fetchAgentCard, type AgentCardInfo } from './lib/card';
import { bytesToHex } from './lib/hex';

type StepStatus = 'idle' | 'running' | 'pass' | 'fail';

interface IdentityResult {
  challengeHex: string;
  blockHeight: string;
  proofTypes: string[];
}

interface AccountResult {
  challenge: string;
  signatureShort: string;
  verified: boolean;
}

interface RegistryResult {
  badge: string;
  verifyCard: RegistryCall | null;
  checkBadge: RegistryCall | null;
  cardPassed: boolean;
  badgePassed: boolean;
}

interface RunEntry {
  time: string;
  identity: string;
  account: string;
  registry: string;
  briefing: string;
  failedSources: string[];
}

const RUN_LOG_KEY = 'trusted-agent-id-run-log';

function loadRunLog(): RunEntry[] {
  try {
    const raw = localStorage.getItem(RUN_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RunEntry[]) : [];
  } catch {
    return [];
  }
}

function shortHash(hex: string, keep = 12): string {
  return hex.length > keep * 2 ? `${hex.slice(0, keep)}…${hex.slice(-keep)}` : hex;
}

function randomNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export default function App() {
  const [provider, setProvider] = useState<WalletApi | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const [nodeHeight, setNodeHeight] = useState<string | null>(null);
  const [nodeError, setNodeError] = useState<string | null>(null);
  const [demoChallenge, setDemoChallenge] = useState<{
    challengeHex: string;
    blockHeight: string;
  } | null>(null);

  const [cardInfo, setCardInfo] = useState<AgentCardInfo | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);

  const [identityStatus, setIdentityStatus] = useState<StepStatus>('idle');
  const [identityResult, setIdentityResult] = useState<IdentityResult | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);

  const [accountStatus, setAccountStatus] = useState<StepStatus>('idle');
  const [accountResult, setAccountResult] = useState<AccountResult | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);

  const [registryStatus, setRegistryStatus] = useState<StepStatus>('idle');
  const [registryResult, setRegistryResult] = useState<RegistryResult | null>(null);
  const [registryError, setRegistryError] = useState<string | null>(null);

  const [briefingStatus, setBriefingStatus] = useState<'idle' | 'running' | 'done'>(
    'idle',
  );
  const [briefing, setBriefing] = useState<{ data: BriefingData; text: string } | null>(
    null,
  );
  const [runLog, setRunLog] = useState<RunEntry[]>(() => loadRunLog());

  const providerRef = useRef<WalletApi | null>(null);
  providerRef.current = provider;

  // ---- initialisation: wallet detection, testnet node, agent card --------
  useEffect(() => {
    let cancelled = false;

    getWalletProvider(5000)
      .then(async (p) => {
        if (cancelled) return;
        setProvider(p);
        const selected = await getSelectedAccount(p).catch(() => undefined);
        if (!cancelled && selected) setAccount(selected);
        p.on('accountChanged', (next: string) => {
          if (cancelled) return;
          setAccount(next || null);
        });
        p.on('accountDisconnected', () => {
          if (cancelled) return;
          setAccount(null);
        });
      })
      .catch(() => {
        if (!cancelled) {
          setWalletError(
            'No Concordium Wallet detected in this browser. The app runs in demo mode — install the Concordium Wallet for Web (Chromium) to run the gate for real.',
          );
        }
      });

    (async () => {
      try {
        const client = getGrpcClient();
        const recent = await getRecentBlock(client);
        if (cancelled) return;
        setNodeHeight(recent.blockHeight.toString());
        setDemoChallenge({
          challengeHex: buildChallenge(recent.blockHash),
          blockHeight: recent.blockHeight.toString(),
        });
      } catch (err) {
        if (!cancelled) {
          setNodeError(
            `Could not reach the testnet node (${TESTNET_NODE_URL}): ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    })();

    fetchAgentCard()
      .then((info) => {
        if (!cancelled) setCardInfo(info);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setCardError(err instanceof Error ? err.message : String(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // When the wallet account changes, proofs made by the old account no longer count.
  useEffect(() => {
    if (account === null) {
      setIdentityStatus('idle');
      setIdentityResult(null);
      setIdentityError(null);
      setAccountStatus('idle');
      setAccountResult(null);
      setAccountError(null);
    }
  }, [account]);

  const handleConnect = useCallback(async () => {
    setConnecting(true);
    setWalletError(null);
    try {
      const p = providerRef.current ?? (await getWalletProvider(5000));
      if (!providerRef.current) setProvider(p);
      const acc = await connectWallet(p);
      if (acc) setAccount(acc);
      else setWalletError('Wallet connected, but no account was selected.');
    } catch (err) {
      setWalletError(
        `Could not connect the wallet: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setConnecting(false);
    }
  }, []);

  // ---- step 1: prove identity (ZK proof) ---------------------------------
  const handleProveIdentity = useCallback(async () => {
    const p = providerRef.current;
    if (!p || !account) {
      setIdentityError('Connect the Concordium Wallet first.');
      return;
    }
    setIdentityStatus('running');
    setIdentityError(null);
    setIdentityResult(null);
    try {
      const client = getGrpcClient();
      const recent = await getRecentBlock(client);
      const challengeHex = buildChallenge(recent.blockHash);
      const statement = buildCredentialStatement(buildZkStatements());
      const presentation = await p.requestVerifiablePresentation(challengeHex, [
        statement,
      ]);
      const cred = presentation.verifiableCredential[0];
      const proofTypes = cred
        ? cred.credentialSubject.proof.proofValue.map((pv) => pv.type)
        : [];
      // Demo verification, exactly as the official tutorial does: the wallet
      // returned a presentation for the requested statements, so the frontend
      // treats it as valid. Production MUST verify it on a backend
      // (web3id-verifier) — see README.
      setIdentityResult({
        challengeHex,
        blockHeight: recent.blockHeight.toString(),
        proofTypes,
      });
      setIdentityStatus('pass');
    } catch (err) {
      setIdentityStatus('fail');
      setIdentityError(err instanceof Error ? err.message : String(err));
    }
  }, [account]);

  // ---- step 2: prove account control (signed challenge) ------------------
  const handleProveAccount = useCallback(async () => {
    const p = providerRef.current;
    if (!p || !account) {
      setAccountError('Connect the Concordium Wallet first.');
      return;
    }
    setAccountStatus('running');
    setAccountError(null);
    setAccountResult(null);
    try {
      const challenge =
        `Prove control of ${account} for ${AGENT_NAME} (Trusted Agent ID)\n` +
        `Nonce: ${randomNonce()}\nTime: ${new Date().toISOString()}`;
      const signature: AccountTransactionSignature = await p.signMessage(
        account,
        challenge,
      );
      const client = getGrpcClient();
      const info = await getAccountInfo(client, account);
      const verified = await verifyChallengeSignature(challenge, signature, info);
      const sigJson = JSON.stringify(signature);
      setAccountResult({
        challenge,
        signatureShort: shortHash(
          sigJson.replace(/[^0-9a-f]/gi, '').slice(0, 64) || sigJson.slice(0, 24),
          12,
        ),
        verified,
      });
      setAccountStatus(verified ? 'pass' : 'fail');
      if (!verified) {
        setAccountError('Signature did not verify against the on-chain account info.');
      }
    } catch (err) {
      setAccountStatus('fail');
      setAccountError(err instanceof Error ? err.message : String(err));
    }
  }, [account]);

  // ---- step 3: verify the agent (registry MCP) ---------------------------
  const handleVerifyRegistry = useCallback(async (badge: string) => {
    setRegistryStatus('running');
    setRegistryError(null);
    setRegistryResult(null);
    try {
      const [verifyCard, checkBadge] = await Promise.all([
        fetchVerifyAgentCard(badge),
        fetchCheckBadge(badge),
      ]);
      const cardPassed = verifyCardPassed(verifyCard);
      const badgePassed = checkBadgePassed(checkBadge);
      setRegistryResult({ badge, verifyCard, checkBadge, cardPassed, badgePassed });
      setRegistryStatus(cardPassed && badgePassed ? 'pass' : 'fail');
      if (!cardPassed || !badgePassed) {
        setRegistryError(
          'One or both registry checks did not pass — see the raw responses below.',
        );
      }
    } catch (err) {
      setRegistryStatus('fail');
      setRegistryError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // ---- step 4: run the briefing (only when the whole gate is green) ------
  const gatePass =
    identityStatus === 'pass' &&
    accountStatus === 'pass' &&
    registryStatus === 'pass';

  const failedChecks: string[] = [];
  if (identityStatus !== 'pass') failedChecks.push('1 — Prove identity');
  if (accountStatus !== 'pass') failedChecks.push('2 — Prove account control');
  if (registryStatus !== 'pass') failedChecks.push('3 — Verify the agent');

  const handleRunBriefing = useCallback(async () => {
    if (!gatePass) return;
    setBriefingStatus('running');
    const data = await fetchBriefingData();
    const text = buildBriefingText(data);
    setBriefing({ data, text });
    setBriefingStatus('done');
    const entry: RunEntry = {
      time: new Date().toISOString(),
      identity: 'age ≥ 18 proven; not in US/KP/RU proven (demo verification)',
      account: `signature verified for ${account ?? 'unknown account'}`,
      registry: `badge ${registryResult?.badge ?? ''} — card hash match + badge valid`,
      briefing: text,
      failedSources: data.failedSources,
    };
    setRunLog((prev) => {
      const next = [entry, ...prev].slice(0, 20);
      try {
        localStorage.setItem(RUN_LOG_KEY, JSON.stringify(next));
      } catch {
        // Storage full or unavailable — the log still shows in this session.
      }
      return next;
    });
  }, [gatePass, account, registryResult]);

  const demoMode = provider === null;

  return (
    <div className="app">
      <header>
        <div>
          <h1>Trusted Agent ID</h1>
          <p className="sub">
            Atlas — an AI agent that proves a verified human stands behind it
            before it acts. Concordium testnet · Concordium × Encode “Trusted
            Agents”.
          </p>
        </div>
        <div className="wallet">
          {account ? (
            <>
              <span className="addr" title={account}>
                {account.slice(0, 12)}…{account.slice(-8)}
              </span>
              <span className="chain">testnet</span>
            </>
          ) : (
            <button onClick={handleConnect} disabled={connecting}>
              {connecting ? 'Connecting…' : 'Connect Concordium Wallet'}
            </button>
          )}
        </div>
      </header>

      {demoMode ? (
        <div className="banner">
          <strong>DEMO MODE — no Concordium Wallet detected.</strong> Everything
          below still works: the app reads the live testnet node, builds the
          real challenge the gate would use, and can verify a registered agent
          through the public MCP endpoints. The three gate steps show what they
          would do — nothing here is faked as a pass. Install the Concordium
          Wallet for Web (Chromium, testnet) to run the gate for real.
        </div>
      ) : (
        <div className="banner ok">
          Wallet detected{account ? ` — connected as ${account.slice(0, 12)}…` : ' — connect an account to run the gate.'}
          {' '}Testnet node: {nodeHeight ? `best block ${nodeHeight}` : nodeError ?? 'connecting…'}
        </div>
      )}
      {walletError && <div className="banner bad">{walletError}</div>}
      {nodeError && <div className="banner bad">{nodeError}</div>}

      <h2>Agent identity card</h2>
      <div className="card">
        <dl className="kv">
          <dt>Agent</dt>
          <dd>
            {AGENT_NAME} (Trusted Agent ID) — market-briefing agent
          </dd>
          <dt>Owner account</dt>
          <dd>
            {AGENT_OWNER_ACCOUNT ||
              account ||
              'Not registered yet — set AGENT_OWNER_ACCOUNT after registration.'}
          </dd>
          <dt>Registry badge</dt>
          <dd>
            {AGENT_BADGE ? (
              <span className="mono">{AGENT_BADGE}</span>
            ) : (
              'Not registered yet — set AGENT_BADGE in src/config/agent.ts after registering Atlas.'
            )}
          </dd>
          <dt>Agent Card</dt>
          <dd>
            <a href={AGENT_CARD_URL} target="_blank" rel="noreferrer">
              {AGENT_CARD_URL}
            </a>
          </dd>
          <dt>Card SHA-256</dt>
          <dd>
            {cardInfo ? (
              <span className="mono">{cardInfo.sha256Hex}</span>
            ) : (
              (cardError ?? 'loading…')
            )}
            <div className="muted">
              Computed live from the served card bytes. This is the hash that
              gets anchored on-chain as metadata_hash at registration.
            </div>
          </dd>
          <dt>Explorer</dt>
          <dd>
            <a href={CCD_EXPLORER_TESTNET} target="_blank" rel="noreferrer">
              CCDExplorer testnet
            </a>
          </dd>
        </dl>
      </div>

      <h2>The identity gate</h2>
      <p className="muted">
        Atlas acts only when all three checks pass. If any check fails, it
        refuses — and says exactly which one.
      </p>

      <div className="steps">
        <section className="card">
          <h3>
            1 — Prove identity (Concordium ID)
            <span
              className={`badge ${identityStatus === 'pass' ? 'pass' : identityStatus === 'fail' ? 'fail' : identityStatus === 'running' ? 'running' : demoMode ? 'demo' : 'idle'}`}
            >
              {identityStatus === 'pass'
                ? 'PROVEN ✓'
                : identityStatus === 'fail'
                  ? 'FAILED ✗'
                  : identityStatus === 'running'
                    ? 'WAITING FOR WALLET…'
                    : demoMode
                      ? 'DEMO'
                      : 'NOT RUN'}
            </span>
          </h3>
          <p className="muted">
            The wallet proves two statements about the owner’s Concordium ID
            without revealing any personal data: age 18 or older, and not
            resident in the US, North Korea or Russia.
          </p>
          <ul className="tight mono">
            <li>AttributeInRange · dob · [18000101, today − 18y]</li>
            <li>AttributeNotInSet · countryOfResidence · [US, KP, RU]</li>
          </ul>
          {demoChallenge && (
            <p className="muted">
              Challenge that would be used right now (SHA-256 of recent testnet
              block #{demoChallenge.blockHeight} + “TRUSTED_AGENT_ID”):{' '}
              <span className="mono">{shortHash(demoChallenge.challengeHex)}</span>
            </p>
          )}
          <button
            onClick={handleProveIdentity}
            disabled={!provider || !account || identityStatus === 'running'}
          >
            Prove identity
          </button>{' '}
          {demoMode && (
            <span className="muted">Connect the wallet to run this step.</span>
          )}
          {identityResult && (
            <>
              <p>
                <strong>Proven:</strong> age ≥ 18 ✓ · not in US/KP/RU ✓
                {identityResult.proofTypes.length > 0 &&
                  ` · proof types returned: ${identityResult.proofTypes.join(', ')}`}
              </p>
              <p className="muted">
                Challenge <span className="mono">{shortHash(identityResult.challengeHex)}</span> ·
                block #{identityResult.blockHeight}
              </p>
              <p className="muted">
                <strong>Demo verification:</strong> the wallet returned a
                presentation for the requested statements, so the frontend
                treats it as valid — exactly as the official Concordium
                tutorial does. Production must verify the proof on a backend
                (web3id-verifier). No name, document, or date of birth was
                shown or stored.
              </p>
            </>
          )}
          {identityError && <p className="muted">Error: {identityError}</p>}
        </section>

        <section className="card">
          <h3>
            2 — Prove account control (signed challenge)
            <span
              className={`badge ${accountStatus === 'pass' ? 'pass' : accountStatus === 'fail' ? 'fail' : accountStatus === 'running' ? 'running' : demoMode ? 'demo' : 'idle'}`}
            >
              {accountStatus === 'pass'
                ? 'VERIFIED ✓'
                : accountStatus === 'fail'
                  ? 'FAILED ✗'
                  : accountStatus === 'running'
                    ? 'WAITING FOR WALLET…'
                    : demoMode
                      ? 'DEMO'
                      : 'NOT RUN'}
            </span>
          </h3>
          <p className="muted">
            The wallet signs a random, time-stamped challenge. The app verifies
            the signature against the account’s credentials fetched from the
            testnet node. No transaction, no fee.
          </p>
          <button
            onClick={handleProveAccount}
            disabled={!provider || !account || accountStatus === 'running'}
          >
            Sign challenge
          </button>{' '}
          {demoMode && (
            <span className="muted">Connect the wallet to run this step.</span>
          )}
          {accountResult && (
            <>
              <p>
                Signature verified against on-chain account info:{' '}
                <strong>{accountResult.verified ? 'yes ✓' : 'no ✗'}</strong>
              </p>
              <pre>{accountResult.challenge}</pre>
              <p className="muted">
                Signature (truncated):{' '}
                <span className="mono">{accountResult.signatureShort}</span>
              </p>
              <p className="muted">
                Verified in the browser with the same cryptography a backend
                would use — demo-grade: production moves this check server-side.
              </p>
            </>
          )}
          {accountError && <p className="muted">Error: {accountError}</p>}
        </section>

        <section className="card">
          <h3>
            3 — Verify the agent (Agent Registry)
            <span
              className={`badge ${registryStatus === 'pass' ? 'pass' : registryStatus === 'fail' ? 'fail' : registryStatus === 'running' ? 'running' : demoMode ? 'demo' : 'idle'}`}
            >
              {registryStatus === 'pass'
                ? 'VERIFIED ✓'
                : registryStatus === 'fail'
                  ? 'FAILED ✗'
                  : registryStatus === 'running'
                    ? 'CHECKING…'
                    : demoMode
                      ? 'DEMO'
                      : 'NOT RUN'}
            </span>
          </h3>
          <p className="muted">
            The hosted Agent Registry MCP service checks the agent on-chain: the
            Agent Card’s SHA-256 against the on-chain metadata_hash, and the
            badge’s registration status. Raw responses are shown verbatim.
          </p>
          {AGENT_BADGE ? (
            <>
              <button
                onClick={() => handleVerifyRegistry(AGENT_BADGE)}
                disabled={registryStatus === 'running'}
              >
                Verify badge {AGENT_BADGE.slice(0, 10)}…
              </button>
            </>
          ) : (
            <>
              <p className="muted">
                <strong>Not configured:</strong> Atlas is not registered yet.
                Register it at{' '}
                <a href={REGISTRY_APP_URL} target="_blank" rel="noreferrer">
                  agent-registry.concordium.com
                </a>{' '}
                (testnet), then paste the badge address into{' '}
                <span className="mono">src/config/agent.ts</span> as AGENT_BADGE.
              </p>
              <button
                onClick={() => handleVerifyRegistry(EXAMPLE_BADGE)}
                disabled={registryStatus === 'running'}
              >
                Try the docs’ example badge (mainnet)
              </button>{' '}
              <span className="muted">
                Runs the real MCP checks against a real registered agent from
                the official docs — to show the wiring works.
              </span>
            </>
          )}
          {registryResult && (
            <>
              <p>
                Badge checked:{' '}
                <span className="mono">{registryResult.badge}</span>
              </p>
              <p>
                Card hash matches on-chain metadata_hash:{' '}
                <strong>{registryResult.cardPassed ? 'yes ✓' : 'no ✗'}</strong>
                {' · '}Badge valid:{' '}
                <strong>{registryResult.badgePassed ? 'yes ✓' : 'no ✗'}</strong>
              </p>
              {registryResult.verifyCard && (
                <>
                  <p className="muted">GET /v1/verify-agent-card/{registryResult.badge} → HTTP {registryResult.verifyCard.status}</p>
                  <pre>{registryResult.verifyCard.raw}</pre>
                </>
              )}
              {registryResult.checkBadge && (
                <>
                  <p className="muted">GET /v1/check-badge/{registryResult.badge} → HTTP {registryResult.checkBadge.status}</p>
                  <pre>{registryResult.checkBadge.raw}</pre>
                </>
              )}
            </>
          )}
          {registryError && <p className="muted">Error: {registryError}</p>}
        </section>
      </div>

      <div className="gate">
        <div>
          <strong>Gate status:</strong>{' '}
          {gatePass
            ? 'all three checks green — Atlas may act.'
            : `blocked — ${failedChecks.join(', ')} not green yet.`}
        </div>
        <div className="spacer" />
        <button
          className="primary"
          onClick={handleRunBriefing}
          disabled={!gatePass || briefingStatus === 'running'}
        >
          {briefingStatus === 'running' ? 'Fetching live data…' : 'Run briefing'}
        </button>
      </div>
      {!gatePass && (
        <p className="muted">
          Atlas refuses to act until the gate is fully green. This is the
          point: an agent that cannot prove who stands behind it does not get
          to speak for them.
        </p>
      )}

      {briefing && (
        <section className="card">
          <h3>Atlas briefing</h3>
          <p>{briefing.text}</p>
          <p className="muted">
            Sources: CoinGecko (prices) · alternative.me (Fear &amp; Greed) ·
            Farside (US spot BTC ETF flow) · fetched{' '}
            {briefing.data.updatedAt?.toLocaleString() ?? '—'}
            {briefing.data.failedSources.length > 0 &&
              ` · unavailable: ${briefing.data.failedSources.join(', ')} (shown as “--”, never invented)`}
          </p>
          <p className="muted">
            Deterministic summary from live data — a plain TypeScript function
            in the browser, not an autonomous process and not an LLM call.
          </p>
        </section>
      )}

      {runLog.length > 0 && (
        <section className="card">
          <h3>Run log</h3>
          <p className="muted">
            Every run, with its timestamp and check results — the accountability
            record. Stored in this browser only; production anchors run records
            on-chain.
          </p>
          <ul className="log">
            {runLog.map((entry, i) => (
              <li key={`${entry.time}-${i}`}>
                <div className="mono">{entry.time}</div>
                <div>Identity: {entry.identity}</div>
                <div>Account: {entry.account}</div>
                <div>Registry: {entry.registry}</div>
                <div>Briefing: {entry.briefing}</div>
                {entry.failedSources.length > 0 && (
                  <div className="muted">
                    Unavailable sources: {entry.failedSources.join(', ')}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2>Honest limits</h2>
      <div className="card">
        <ul className="tight">
          <li>
            <strong>The badge proves accountability, not endorsement.</strong>{' '}
            A verified human stands behind the agent. Concordium does not
            review the agent’s code or use case — and neither does this demo.
          </li>
          <li>
            <strong>The ZK proof proves one attribute, not a person.</strong>{' '}
            It shows the identity behind an account is over 18 and not from a
            restricted country. It does not identify the person, and it does
            not prove the agent is honest or competent.
          </li>
          <li>
            <strong>Frontend proof acceptance is demo-grade.</strong> A
            production verifier checks the proof cryptographically on a backend
            (web3id-verifier), enforces challenge freshness, and rejects
            replays. This demo treats a returned presentation as valid, exactly
            as the official tutorial does.
          </li>
          <li>
            <strong>Testnet identities are mock identities</strong> with
            self-entered attributes. The demo proves the mechanism, not a
            real-world KYC check. On mainnet the same flow uses a regulated
            identity provider with passport + liveness.
          </li>
          <li>
            <strong>The agent’s actions are not on-chain.</strong> The run log
            lives in this browser. A production audit trail anchors run records
            on-chain or in tamper-evident storage.
          </li>
        </ul>
      </div>

      <footer>
        <p>
          Trusted Agent ID · Built by Mohammad Modares for the Concordium ×
          Encode “Trusted Agents” hackathon ·{' '}
          <a href={APP_URL} target="_blank" rel="noreferrer">
            App
          </a>{' '}
          ·{' '}
          <a href={AGENT_CARD_URL} target="_blank" rel="noreferrer">
            Agent Card
          </a>{' '}
          ·{' '}
          <a
            href="https://github.com/mohammad-modares/trusted-agent-id"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>{' '}
          · Testnet node {TESTNET_NODE_URL}
        </p>
      </footer>
    </div>
  );
}
