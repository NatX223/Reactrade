import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DiscoverScreen, Lookup } from "@/components/app/discover/DiscoverScreen";
import { isAddress } from "@/lib/format";

export const metadata: Metadata = {
  title: "Reactrade: Discover traders",
};

export default function DiscoverPage({ searchParams }: PageProps<"/app">) {
  return (
    <DiscoverScreen
      lookup={
        <Suspense fallback={<Lookup />}>
          <LookupFromLanding searchParams={searchParams} />
        </Suspense>
      }
    />
  );
}

/**
 * The landing page's "Follow wallet" form sends ?wallet=. A valid address goes
 * straight to that trader; anything else is left in the lookup field.
 */
async function LookupFromLanding({
  searchParams,
}: {
  searchParams: PageProps<"/app">["searchParams"];
}) {
  const { wallet } = await searchParams;
  const value = typeof wallet === "string" ? wallet.trim() : "";
  if (isAddress(value)) redirect(`/app/trader/${value}`);
  return <Lookup initial={value} />;
}
