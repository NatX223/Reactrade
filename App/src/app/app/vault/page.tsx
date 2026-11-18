import type { Metadata } from "next";
import { VaultScreen } from "@/components/app/vault/VaultScreen";

export const metadata: Metadata = {
  title: "Reactrade: Your copy",
};

export default function VaultPage() {
  return <VaultScreen />;
}
