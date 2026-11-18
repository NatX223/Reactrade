import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CopyScreen } from "@/components/app/copy/CopyScreen";
import { isAddress } from "@/lib/format";

export const metadata: Metadata = {
  title: "Reactrade: Copy a trader",
};

export default function CopyPage({ params }: PageProps<"/app/trader/[address]/copy">) {
  return (
    <Suspense>
      {params.then(({ address }) => {
        if (!isAddress(address)) notFound();
        return <CopyScreen address={address} />;
      })}
    </Suspense>
  );
}
