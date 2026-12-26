"use client";

import { useActionState } from "react";
import { login } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, { error: "" });
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form action={action} className="card w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-ink text-sm font-semibold text-white">V</span>
          <span className="text-base font-semibold">Vendas CSG</span>
        </div>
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
