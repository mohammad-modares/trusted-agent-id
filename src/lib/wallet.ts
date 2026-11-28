// Concordium Wallet for Web — detection and connection.
//
// The wallet is a Chromium extension that injects `window.concordium`.
// It is NOT available on mobile browsers. If it is not installed, every call
// here fails with a clear error and the app stays in demo mode.

import {
  detectConcordiumProvider,
  type WalletApi,
} from '@concordium/browser-wallet-api-helpers';

/** Find the injected wallet API (rejects after `timeoutMs` if not installed). */
export async function getWalletProvider(timeoutMs = 5000): Promise<WalletApi> {
  return detectConcordiumProvider(timeoutMs);
}

/**
 * Request a connection; returns the connected account address, or undefined
 * if the user has no account connected yet.
 */
export async function connectWallet(provider: WalletApi): Promise<string | undefined> {
  return provider.connect();
}

/** The most recently selected connected account, if any. */
export async function getSelectedAccount(
  provider: WalletApi,
): Promise<string | undefined> {
  return provider.getMostRecentlySelectedAccount();
}
