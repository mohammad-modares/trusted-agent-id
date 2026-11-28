// Pin the new Agent Card hash on-chain for Atlas (Agent #1556, testnet).
//
// One-shot helper page: connects the Concordium Browser Wallet (desktop
// Chrome/Brave extension) and sends a single CIS-8004.setAgentURI contract
// update with the parameter bytes built by the official Agent Registry MCP
// service (GET /v1/build-set-agent-uri/{badge}?metadata_hash_hex=...).
// The user reviews and signs the transaction in their own wallet. This page
// never sees, asks for, or stores any seed phrase or private key.

import { detectConcordiumProvider, type WalletApi } from '@concordium/browser-wallet-api-helpers';
import {
  AccountTransactionType,
  CcdAmount,
  ContractAddress,
  Energy,
  ReceiveName,
} from '@concordium/web-sdk';

const OWNER_ACCOUNT = '3Y6ujMJBsFnGCSTAQ774PFV1Pw9Am1v9PGv79VgtmKx1uzs4St';
const TESTNET_GENESIS_HASH =
  '4221332d34e1694168c2a0c0b3fd0f273809612cb13d000d5c2e00e85f50f796';
// Serialized setAgentURI parameters from the MCP service: token_id 1556
// (CIS-2 TokenIdU64 encoding), agent_uri None (keep the current URL),
// metadata_hash Some(<new card SHA-256 bytes>).
const PARAMETER_HEX =
  '0814060000000000000001c8af4d2ac8ca879e391fbfa21b78cd3ec119c5d81441ce0f6ea84e1bd450dd23';
const CONTRACT_INDEX = 12802n;
const MAX_ENERGY = 30000;

const statusEl = document.getElementById('status') as HTMLDivElement;
const connectBtn = document.getElementById('connect') as HTMLButtonElement;
const submitBtn = document.getElementById('submit') as HTMLButtonElement;

function setStatus(text: string): void {
  statusEl.textContent = text;
}

let provider: WalletApi | undefined;
let account: string | undefined;

connectBtn.addEventListener('click', async () => {
  try {
    setStatus('Looking for the Concordium Browser Wallet extension…');
    provider = await detectConcordiumProvider(5000);
    setStatus('Requesting a wallet connection — approve it in the wallet popup…');
    account = await provider.connect();
    if (!account) {
      setStatus('No account connected. Connect an account in the wallet and try again.');
      return;
    }
    const genesis = await provider.getSelectedChain();
    const lines = [`Connected account: ${account}`];
    if (genesis) lines.push(`Wallet chain genesis hash: ${genesis}`);
    if (account !== OWNER_ACCOUNT) {
      lines.push(
        'STOP: the connected account is NOT the agent owner account. Switch to the owner account in the wallet and reconnect.',
      );
      setStatus(lines.join('\n'));
      return;
    }
    if (genesis && genesis !== TESTNET_GENESIS_HASH) {
      lines.push('STOP: the wallet is NOT on testnet. Switch the wallet to Testnet and reconnect.');
      setStatus(lines.join('\n'));
      return;
    }
    lines.push('Checks passed: owner account, testnet. You can sign the update now.');
    setStatus(lines.join('\n'));
    submitBtn.disabled = false;
  } catch (e) {
    setStatus(
      `Could not connect a wallet: ${e instanceof Error ? e.message : String(e)}\n` +
        'This page needs the Concordium Browser Wallet extension on desktop Chrome/Brave.',
    );
  }
});

submitBtn.addEventListener('click', async () => {
  if (!provider || !account) {
    setStatus('Connect the wallet first.');
    return;
  }
  try {
    submitBtn.disabled = true;
    setStatus(
      'Sending the update to the wallet — review it there and approve only if it matches the table above (contract 12802, CIS-8004.setAgentURI, 0 CCD, max energy 30,000)…',
    );
    const txHash = await provider.sendTransaction(
      account,
      AccountTransactionType.Update,
      {
        amount: CcdAmount.zero(),
        address: ContractAddress.create(CONTRACT_INDEX, 0n),
        receiveName: ReceiveName.fromString('CIS-8004.setAgentURI'),
        maxContractExecutionEnergy: Energy.create(MAX_ENERGY),
      },
      PARAMETER_HEX,
    );
    setStatus(
      `Submitted! Transaction hash: ${txHash}\n` +
        `View it: https://ccdexplorer.io/testnet/transaction/${txHash}\n` +
        'Wait for finalization, then re-check the badge — badge_valid should become true.',
    );
  } catch (e) {
    setStatus(
      `The transaction was NOT submitted: ${e instanceof Error ? e.message : String(e)}\n` +
        'If you rejected it in the wallet, that is fine — nothing changed on-chain. Try again when ready.',
    );
    submitBtn.disabled = false;
  }
});
