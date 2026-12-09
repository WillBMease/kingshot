import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { KID } from "@/lib/config";
import { PageHeader, Placeholder } from "@/components/kit";
import { KingdomCompare } from "@/components/KingdomCompare";

export const metadata: Metadata = { title: "Neighbouring kingdoms" };

export default function KingdomsPage() {
  return (
    <>
      <PageHeader back={{ href: "/kingdom", label: "Kingdom" }} title="Neighbouring kingdoms" sub={<>Kingdom #{KID} and the kingdoms opened around the same time</>} />
      <Suspense fallback={<Placeholder className="h-[400px]" />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  await connection();
  return <KingdomCompare />;
}
