import type { Metadata } from "next";
import { Anybody } from "next/font/google";
import "./globals.css";

// The echo effect depends on the width axis: font-variation-settings: 'wdth' N.
const anybody = Anybody({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Reactrade: copy any wallet",
  description:
    "Paste a trader's address. Their swaps are copied into your own vault, inside limits you set.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={anybody.variable}>
      <body>{children}</body>
    </html>
  );
}
