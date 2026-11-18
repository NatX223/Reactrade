import Link from "next/link";
import styles from "./Nav.module.css";

export function Nav() {
  return (
    <header>
      <nav aria-label="Main" className={styles.nav}>
        <a href="#top" className={styles.wordmark}>
          <span aria-hidden="true" className={styles.wordmarkEcho}>
            Reactrade
          </span>
          <span className={styles.wordmarkSolid}>Reactrade</span>
        </a>
        <div className={styles.links}>
          <a href="#how" className={styles.link}>
            How it works
          </a>
          <a href="#cost" className={styles.link}>
            What lag costs
          </a>
          <a href="#limits" className={styles.link}>
            Your limits
          </a>
          <Link href="/app" className={`pill ${styles.openApp}`}>
            Open app
          </Link>
        </div>
      </nav>
    </header>
  );
}
