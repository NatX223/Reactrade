import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer data-theme="dark" className={styles.footer}>
      <div className={styles.inner}>
        <span>Reactrade, built for the Reactive Omni Buildathon</span>
        <span className={styles.links}>
          <a href="#top" className={styles.link}>
            GitHub [LINK]
          </a>
          <a href="#top" className={styles.link}>
            Docs [LINK]
          </a>
        </span>
      </div>
    </footer>
  );
}
