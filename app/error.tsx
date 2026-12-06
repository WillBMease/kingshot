"use client";

import { Section } from "@/components/kit";
import { Button } from "@/components/ui/button";

// Shown when a page fails to load, most likely because Postgres isn't running.
// Production builds hide server error details, so this gives the likely cause and fix instead.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error && "digest" in error ? String(error.digest) : null;
  return (
    <Section title={<>Couldn&apos;t load the roster data</>} contentClassName="space-y-3 [&_code]:font-mono [&_code]:text-[12.5px]">
      <p>
        The app couldn&apos;t read from the <code>kingshot</code> Postgres database. Usually that means
        Postgres isn&apos;t running. Open <strong>Postgres.app</strong> and start the server (or turn on
        &ldquo;Automatically start at login&rdquo; in its settings), then try again.
      </p>
      <p className="text-muted-foreground">
        Details are in <code>web/data/logs/server.log</code>{digest && <> (error id <code>{digest}</code>)</>}.
      </p>
      <Button variant="outline" size="lg" onClick={() => retry()}>Try again</Button>
    </Section>
  );
}
