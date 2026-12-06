"use client";

import { Section } from "@/components/kit";
import { Button } from "@/components/ui/button";

// Shown when a page fails to load. Visitors are alliance members on phones, so it says what to do
// rather than what broke; production hides the server error, but the id matches the server logs.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error && "digest" in error ? String(error.digest) : null;
  return (
    <Section title={<>Couldn&apos;t load this page</>} contentClassName="space-y-3">
      <p>
        Something went wrong reading the roster data. It&apos;s usually brief: try again in a moment.
        If it keeps happening, let an officer know.
      </p>
      {digest && <p className="text-xs text-muted-foreground">Error id <code className="font-mono">{digest}</code></p>}
      <Button variant="outline" size="lg" onClick={() => retry()}>Try again</Button>
    </Section>
  );
}
