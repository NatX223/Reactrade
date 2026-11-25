import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // Optional peers of @coinbase/cdp-sdk (via RainbowKit → wagmi's Base Account
    // connector). Only its x402 payment helpers import them; the app never does.
    resolveAlias: Object.fromEntries(
      [
        "@x402/core/client",
        "@x402/evm",
        "@x402/evm/exact/client",
        "@x402/evm/upto/client",
        "@x402/svm/exact/client",
      ].map((m) => [m, "./src/lib/stubs/x402.ts"]),
    ),
    rules: {
      "*.css": {
        // Skip CSS Modules: re-emitting them `as: "*.css"` turns them into
        // global stylesheets and every imported class name becomes undefined.
        condition: { not: { path: /\.module\.css$/ } },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
