import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { RPC_URL, WC_PROJECT_ID } from "./contracts";

/**
 * Base Sepolia only. WalletConnect-based wallets are listed only when a
 * project id is set; injected wallets (MetaMask, Rabby, Coinbase extension)
 * work without one.
 */
const connectors = connectorsForWallets(
  [
    {
      groupName: "Wallets",
      wallets: WC_PROJECT_ID
        ? [metaMaskWallet, rabbyWallet, coinbaseWallet, walletConnectWallet, injectedWallet]
        : [injectedWallet, coinbaseWallet],
    },
  ],
  { appName: "Reactrade", projectId: WC_PROJECT_ID || "unset" },
);

export const wagmiConfig = createConfig({
  chains: [baseSepolia],
  connectors,
  transports: { [baseSepolia.id]: http(RPC_URL) },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
