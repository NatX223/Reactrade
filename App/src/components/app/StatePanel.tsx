"use client";

import Link from "next/link";
import { ConnectButton } from "./AppNav";
import ui from "./ui.module.css";
import navStyles from "./AppNav.module.css";

/** Not connected: the sentence and the connect button. */
export function ConnectPanel({ message }: { message: string }) {
  return (
    <section className={ui.statePanel}>
      <h2 className={ui.stateTitle}>{message}</h2>
      <ConnectButton className={navStyles.connectLarge} />
    </section>
  );
}

export function NotCopyingPanel() {
  return (
    <section className={ui.statePanel}>
      <h2 className={ui.stateTitle}>You&apos;re not copying anyone yet.</h2>
      <Link href="/app" className={ui.cta}>
        Find a wallet
      </Link>
    </section>
  );
}
