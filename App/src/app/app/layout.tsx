import { WalletProvider } from "@/lib/wallet";
import styles from "./layout.module.css";

// The app uses the Night theme only.
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div data-theme="dark" className={styles.shell}>
      <WalletProvider>{children}</WalletProvider>
    </div>
  );
}
