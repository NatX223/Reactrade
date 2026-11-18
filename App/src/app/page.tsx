import { ClosingCta } from "@/components/landing/ClosingCta";
import { Footer } from "@/components/landing/Footer";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LagCost } from "@/components/landing/LagCost";
import { Limits } from "@/components/landing/Limits";
import { Nav } from "@/components/landing/Nav";
import styles from "./page.module.css";

export default function Home() {
  return (
    <div className={styles.page}>
      <Nav />
      <main>
        <Hero />
        <HowItWorks />
        <LagCost />
        <Limits />
        <ClosingCta />
      </main>
      <Footer />
    </div>
  );
}
