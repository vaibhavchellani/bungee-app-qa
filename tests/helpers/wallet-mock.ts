import { Page } from '@playwright/test';

const IMPERSONATED_ADDRESS = '0x97454F63Df8eFDaBF7ed6f634C7922035E899971';

const RPC_MAP: Record<number, string> = {
  1: 'https://eth.llamarpc.com',
  10: 'https://mainnet.optimism.io',
  56: 'https://bsc-dataseed.binance.org',
  137: 'https://polygon-rpc.com',
  8453: 'https://mainnet.base.org',
  42161: 'https://arb1.arbitrum.io/rpc',
  43114: 'https://api.avax.network/ext/bc/C/rpc',
};

// Returns the init script string to inject into the page
function getWalletInitScript() {
  return `
    (function() {
      const ADDRESS = '${IMPERSONATED_ADDRESS}'.toLowerCase();
      const RPC_MAP = ${JSON.stringify(RPC_MAP)};
      let currentChainId = 8453; // Base

      function toHex(num) {
        return '0x' + num.toString(16);
      }

      async function proxyRpcCall(method, params) {
        const rpcUrl = RPC_MAP[currentChainId] || RPC_MAP[8453];
        const response = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: Date.now(),
            method,
            params,
          }),
        });
        const data = await response.json();
        if (data.error) throw new Error(data.error.message);
        return data.result;
      }

      const listeners = {};

      const ethereum = {
        isMetaMask: true,
        isConnected: () => true,
        selectedAddress: ADDRESS,
        chainId: toHex(currentChainId),
        networkVersion: String(currentChainId),

        on(event, handler) {
          if (!listeners[event]) listeners[event] = [];
          listeners[event].push(handler);
          return this;
        },

        removeListener(event, handler) {
          if (listeners[event]) {
            listeners[event] = listeners[event].filter(h => h !== handler);
          }
          return this;
        },

        removeAllListeners(event) {
          if (event) delete listeners[event];
          else Object.keys(listeners).forEach(k => delete listeners[k]);
          return this;
        },

        emit(event, ...args) {
          if (listeners[event]) {
            listeners[event].forEach(h => {
              try { h(...args); } catch(e) { console.error('Event handler error:', e); }
            });
          }
        },

        async request({ method, params }) {
          switch (method) {
            case 'eth_requestAccounts':
            case 'eth_accounts':
              return [ADDRESS];

            case 'eth_chainId':
              return toHex(currentChainId);

            case 'net_version':
              return String(currentChainId);

            case 'wallet_switchEthereumChain': {
              const chainId = parseInt(params[0].chainId, 16);
              if (RPC_MAP[chainId]) {
                currentChainId = chainId;
                ethereum.chainId = toHex(chainId);
                ethereum.networkVersion = String(chainId);
                ethereum.emit('chainChanged', toHex(chainId));
                return null;
              }
              throw { code: 4902, message: 'Chain not supported' };
            }

            case 'wallet_addEthereumChain': {
              const chainId = parseInt(params[0].chainId, 16);
              if (params[0].rpcUrls && params[0].rpcUrls[0]) {
                RPC_MAP[chainId] = params[0].rpcUrls[0];
              }
              currentChainId = chainId;
              ethereum.chainId = toHex(chainId);
              ethereum.networkVersion = String(chainId);
              ethereum.emit('chainChanged', toHex(chainId));
              return null;
            }

            case 'eth_sendTransaction':
            case 'eth_signTransaction':
            case 'eth_sign':
            case 'personal_sign':
            case 'eth_signTypedData':
            case 'eth_signTypedData_v4':
              throw { code: 4001, message: 'User rejected request (read-only mode)' };

            case 'eth_getBalance':
            case 'eth_call':
            case 'eth_getCode':
            case 'eth_blockNumber':
            case 'eth_getBlockByNumber':
            case 'eth_getTransactionCount':
            case 'eth_estimateGas':
            case 'eth_gasPrice':
            case 'eth_getStorageAt':
            case 'eth_getLogs':
              return proxyRpcCall(method, params);

            case 'wallet_getPermissions':
              return [{ parentCapability: 'eth_accounts' }];

            case 'wallet_requestPermissions':
              return [{ parentCapability: 'eth_accounts' }];

            default:
              // Try proxying unknown methods
              try {
                return await proxyRpcCall(method, params);
              } catch(e) {
                console.warn('Unhandled wallet method:', method, e);
                throw { code: -32601, message: 'Method not supported: ' + method };
              }
          }
        },

        // Legacy send method
        send(methodOrPayload, paramsOrCallback) {
          if (typeof methodOrPayload === 'string') {
            return ethereum.request({ method: methodOrPayload, params: paramsOrCallback });
          }
          return ethereum.request({ method: methodOrPayload.method, params: methodOrPayload.params });
        },

        sendAsync(payload, callback) {
          ethereum.request({ method: payload.method, params: payload.params })
            .then(result => callback(null, { id: payload.id, jsonrpc: '2.0', result }))
            .catch(error => callback(error));
        },

        enable() {
          return ethereum.request({ method: 'eth_requestAccounts' });
        },
      };

      // Set up window.ethereum before the app loads
      Object.defineProperty(window, 'ethereum', {
        value: ethereum,
        writable: false,
        configurable: true,
      });

      // Also announce via EIP-6963 for modern dApps
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
        detail: {
          info: {
            uuid: 'mock-wallet-uuid',
            name: 'Mock Wallet',
            icon: 'data:image/svg+xml,<svg></svg>',
            rdns: 'io.mock.wallet',
          },
          provider: ethereum,
        },
      }));

      // Listen for provider requests
      window.addEventListener('eip6963:requestProvider', () => {
        window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
          detail: {
            info: {
              uuid: 'mock-wallet-uuid',
              name: 'Mock Wallet',
              icon: 'data:image/svg+xml,<svg></svg>',
              rdns: 'io.mock.wallet',
            },
            provider: ethereum,
          },
        }));
      });
    })();
  `;
}

/**
 * Inject mock wallet provider into the page before navigation.
 * Call this BEFORE page.goto().
 */
export async function injectWallet(page: Page) {
  await page.addInitScript(getWalletInitScript());
}

export { IMPERSONATED_ADDRESS, RPC_MAP };
