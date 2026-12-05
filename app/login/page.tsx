import { Suspense } from "react";
import type { Metadata } from "next";
import { safeNext } from "@/lib/auth";
import { login } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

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
    <form action={login} className="panel login">
      <h1 style={{ fontSize: 22 }}>Kingdom #2567 tracker</h1>
      <p className="sub">Alliance officers only. Ask an R4/R5 for the password.</p>
      <input type="hidden" name="next" value={safeNext(sp.next)} />
      <label htmlFor="pw" className="sub" style={{ fontSize: 13 }}>Password</label>
      <input id="pw" type="password" name="password" autoComplete="current-password" required autoFocus />
      {sp.error && <p className="error-text" role="alert">That password didn&apos;t match.</p>}
      <button className="button" type="submit">Sign in</button>
    </form>
  );
}
