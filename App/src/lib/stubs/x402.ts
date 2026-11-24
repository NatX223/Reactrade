/**
 * Stand-in for the optional `@x402/*` peer dependencies of `@coinbase/cdp-sdk`,
 * which RainbowKit pulls in through wagmi's Base Account connector. Only the
 * SDK's x402 payment helpers use them, and the app never calls those, so the
 * bundle gets this stub instead (see turbopack.resolveAlias in next.config.ts).
 */
const unavailable = (): never => {
  throw new Error("x402 payments are not available in this app");
};

export const toClientEvmSigner = unavailable;
export default {};
