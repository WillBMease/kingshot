import { Suspense } from "react";
import type { Metadata } from "next";
import { safeNext } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { login } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

const PROBLEM: Record<string, string> = {
  wrong: "That password didn't match.",
  blocked: "Too many wrong tries. Wait 15 minutes, then try again.",
  off: "Officer sign-in isn't set up yet.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={null}>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  return (
    <Card className="mx-auto mt-[8vh] w-full max-w-[360px] sm:mt-[12vh]">
      <form action={login}>
        <CardHeader className="mb-4">
          <h1 className="font-display text-[22px] leading-tight tracking-wide">Officer sign-in</h1>
          <CardDescription className="text-[13px]">For adding and correcting Bear Trap runs. Ask an R4 or R5 for the password.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <input type="hidden" name="next" value={safeNext(sp.next)} />
          <label htmlFor="pw" className="text-[13px] text-muted-foreground">Password</label>
          <Input id="pw" type="password" name="password" autoComplete="current-password" required autoFocus
            aria-invalid={sp.error ? true : undefined} className="h-10 bg-well" />
          {sp.error && <p className="text-[13px] text-bad" role="alert">{PROBLEM[String(sp.error)] ?? PROBLEM.wrong}</p>}
          <Button type="submit" size="lg" className="mt-2 h-10 w-full font-semibold">Sign in</Button>
        </CardContent>
      </form>
    </Card>
  );
}
