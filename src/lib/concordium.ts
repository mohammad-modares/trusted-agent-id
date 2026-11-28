// Concordium node access + ZK-proof challenge construction.
//
// Everything here follows the official "Using ID in dApps" tutorial
// (https://docs.concordium.com/en/mainnet/tutorials/using-ID-in-dApps/zk-proofs-tutorial.html)
// and the official "Verifying account ownership" tutorial — same calls, same
// statement shapes, adapted to this app's context string.
//
// Verified live 28 Nov 2026:
// - `new ConcordiumGRPCWebClient('grpc.testnet.concordium.com', 20000)` FAILS
//   in the browser (its transport builds a scheme-less base URL, which fetch
//   cannot resolve). The working pattern is the tutorial's:
//   `new ConcordiumGRPCClient(new GrpcWebFetchTransport({ baseUrl:
//   'https://grpc.testnet.concordium.com:20000' }))` — confirmed live
//   (bestBlockHeight 51,396,597 at check time).

import {
  AccountAddress,
  ConcordiumGRPCClient,
  sha256,
  verifyMessageSignature,
  type AccountCredentialStatement,
  type AccountInfo,
  type AccountTransactionSignature,
  type AtomicStatementV2,
  type AttributeKey,
  type BlockHash,
} from '@concordium/web-sdk';
import { GrpcWebFetchTransport } from '@protobuf-ts/grpcweb-transport';
import { CONTEXT_STRING, RESTRICTED_COUNTRIES, TESTNET_NODE_URL } from '../config/agent';
import { bytesToHex, utf8ToBytes } from './hex';

/** Number of blocks behind the best block the "recent block" sits at. */
export const RECENT_BLOCK_DURATION = 10n;

let grpcClient: ConcordiumGRPCClient | undefined;

export function getGrpcClient(): ConcordiumGRPCClient {
  if (!grpcClient) {
    grpcClient = new ConcordiumGRPCClient(
      new GrpcWebFetchTransport({ baseUrl: TESTNET_NODE_URL }),
    );
  }
  return grpcClient;
}

export interface RecentBlock {
  blockHash: BlockHash.Type;
  blockHeight: bigint;
}

/** Best block height minus RECENT_BLOCK_DURATION, and that block's hash. */
export async function getRecentBlock(
  client: ConcordiumGRPCClient,
): Promise<RecentBlock> {
  const status = await client.getConsensusStatus();
  const recentBlockHeight = status.bestBlockHeight - RECENT_BLOCK_DURATION;
  const hashes = await client.getBlocksAtHeight(recentBlockHeight);
  const blockHash = hashes[0];
  if (!blockHash) {
    throw new Error(`No block found at height ${recentBlockHeight}`);
  }
  return { blockHash, blockHeight: recentBlockHeight };
}

/**
 * Challenge = SHA-256(recent block hash bytes || context string bytes),
 * hex-encoded. The block hash makes the proof time-limited; the context
 * string is a domain separator so the proof cannot be replayed on another app.
 */
export function buildChallenge(blockHash: BlockHash.Type): string {
  const digest = sha256([blockHash.buffer, utf8ToBytes(CONTEXT_STRING)]);
  return bytesToHex(digest);
}

/** Upper bound of the "over 18" date-of-birth range: today minus 18 years. */
export function age18UpperBound(now: Date = new Date()): string {
  const d = new Date(now);
  d.setFullYear(d.getFullYear() - 18);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

/**
 * The ZK statements Atlas asks the wallet to prove. No attribute value is
 * revealed — the wallet returns yes/no proofs only:
 * - dob in [18000101, <today minus 18y>]  →  age ≥ 18
 * - countryOfResidence not in ["US", "KP", "RU"]  →  not from a restricted country
 */
export function buildZkStatements(
  now: Date = new Date(),
): AtomicStatementV2<AttributeKey>[] {
  return [
    {
      type: 'AttributeInRange',
      attributeTag: 'dob',
      lower: '18000101',
      upper: age18UpperBound(now),
    },
    {
      type: 'AttributeNotInSet',
      attributeTag: 'countryOfResidence',
      set: [...RESTRICTED_COUNTRIES],
    },
  ];
}

/**
 * Credential statement for an account credential (Concordium ID). Accepts all
 * identity providers (issuers 0–7), exactly as the official tutorial does.
 */
export function buildCredentialStatement(
  statements: AtomicStatementV2<AttributeKey>[],
): AccountCredentialStatement {
  return {
    idQualifier: {
      type: 'cred',
      issuers: [0, 1, 2, 3, 4, 5, 6, 7],
    },
    statement: statements,
  };
}

/** Fetch on-chain account info (credentials) for signature verification. */
export async function getAccountInfo(
  client: ConcordiumGRPCClient,
  account: string,
): Promise<AccountInfo> {
  return client.getAccountInfo(AccountAddress.fromBase58(account));
}

/**
 * Verify a signed challenge against the account's on-chain credentials.
 * This is the same `verifyMessageSignature` the official tutorial's backend
 * calls — here it runs in the browser so the demo needs no backend. That is
 * demo-grade by design: production must verify on a backend (see README).
 */
export async function verifyChallengeSignature(
  challenge: string,
  signature: AccountTransactionSignature,
  accountInfo: AccountInfo,
): Promise<boolean> {
  return verifyMessageSignature(challenge, signature, accountInfo);
}
