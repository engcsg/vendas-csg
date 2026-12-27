"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Logo } from "@/components/logo";
import { login } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, { error: "" });
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form action={action} className="card w-full max-w-sm p-8">
        <Link href="/" className="mb-6 inline-block text-base">
          <Logo size={32} />
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">Entrar</h1>
        <p className="mt-1 mb-6 text-muted">Use a senha de administrador do servidor.</p>
        <label className="label" htmlFor="password">
          Senha
        </label>
        <input id="password" name="password" type="password" required autoFocus className="input" />
        {state.error && <p className="mt-3 text-[13px] text-bad">{state.error}</p>}
        <button className="btn btn-primary mt-5 w-full" disabled={pending}>
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
