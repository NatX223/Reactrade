import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TraderScreen } from "@/components/app/trader/TraderScreen";
import { isAddress } from "@/lib/format";

export const metadata: Metadata = {
  title: "Reactrade: Trader",
};

export default function TraderPage({ params }: PageProps<"/app/trader/[address]">) {
  return (
    <Suspense>
      {params.then(({ address }) => {
        if (!isAddress(address)) notFound();
        return <TraderScreen address={address} />;
      })}
    </Suspense>
  );
}
