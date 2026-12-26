"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import type { ActionResult } from "./client";

type FormAction = (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;

/** Formulário ligado a uma server action, com erro, confirmação e redirecionamento. */
export function ActionForm({ action, children, submit, className }: { action: FormAction; children: React.ReactNode; submit: string; className?: string }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(action, null);
  useEffect(() => {
    if (state?.ok && state.redirect) router.push(state.redirect);
  }, [state, router]);
  return (
    <form action={formAction} className={className}>
      {children}
      <div className="mt-5 flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>
          {pending ? "Salvando…" : submit}
        </button>
        {state && !state.ok && <span className="text-[13px] text-bad">{state.error}</span>}
        {state?.ok && state.message && <span className="text-[13px] text-accent">{state.message}</span>}
      </div>
    </form>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </label>
  );
}

/** Linhas de atributo (ID do marketplace + valor), ex.: COLOR = Preto. */
export function AttrEditor({ initial }: { initial: Array<{ id: string; value: string }> }) {
  const [rows, setRows] = useState(initial.length ? initial.map((r, i) => ({ ...r, key: i })) : []);
  const [next, setNext] = useState(initial.length);
  return (
    <div className="flex flex-col gap-2">
      {rows.map((r) => (
        <div key={r.key} className="flex gap-2">
          <input name="attr_id" defaultValue={r.id} placeholder="ID (ex.: COLOR)" className="input w-28 shrink-0 font-mono uppercase sm:w-48" />
          <input name="attr_value" defaultValue={r.value} placeholder="Valor" className="input" />
          <button type="button" className="btn btn-sm h-9 px-2" aria-label="Remover atributo" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-sm self-start"
        onClick={() => {
          setRows([...rows, { id: "", value: "", key: next }]);
          setNext(next + 1);
        }}
      >
        <Plus size={14} /> Adicionar atributo
      </button>
    </div>
  );
}

export function CountedInput({ name, defaultValue, max, className = "input" }: { name: string; defaultValue: string; max: number; className?: string }) {
  const [value, setValue] = useState(defaultValue);
  const over = value.length > max;
  return (
    <div>
      <input name={name} value={value} onChange={(e) => setValue(e.target.value)} className={className} />
      <span className={`mt-1 block text-xs ${over ? "text-bad" : "text-faint"}`}>
        {value.length} de {max} caracteres{over ? ". Acima do limite usual do Mercado Livre." : ""}
      </span>
    </div>
  );
}
