"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

export type ActionResult = { ok: true; message?: string; redirect?: string } | { ok: false; error: string };

/** Botão que chama uma server action, mostra o andamento e o erro, e atualiza a tela. */
export function ActionButton({
  action,
  children,
  className = "btn",
  confirm,
  pendingLabel,
}: {
  action: () => Promise<ActionResult>;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
  pendingLabel?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setResult(null);
          start(async () => {
            try {
              const r = await action();
              setResult(r);
              if (r.ok && r.redirect) router.push(r.redirect);
              else router.refresh();
            } catch (err) {
              setResult({ ok: false, error: err instanceof Error ? err.message : "Falha inesperada." });
            }
          });
        }}
      >
        {pending ? (pendingLabel ?? "Aguarde…") : children}
      </button>
      {result && !result.ok && <span className="max-w-xs text-xs text-bad">{result.error}</span>}
      {result?.ok && result.message && <span className="max-w-xs text-xs text-accent">{result.message}</span>}
    </span>
  );
}

/** Recarrega os dados da página enquanto algo roda em segundo plano (revisão da IA, publicação). */
export function AutoRefresh({ active, everyMs = 3000 }: { active: boolean; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), everyMs);
    return () => clearInterval(t);
  }, [active, everyMs, router]);
  return null;
}

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
        active ? "bg-surface text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-muted hover:bg-wash hover:text-ink"
      }`}
    >
      {children}
    </Link>
  );
}

/** Navegação em telas pequenas: barra no topo e menu que abre por cima da página. */
export function MobileNav({ brand, children }: { brand: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  // O menu vale só para a página em que foi aberto: ao navegar, fecha sozinho.
  const open = openAt === pathname;
  return (
    <div className="sticky top-0 z-30 lg:hidden">
      <div className="flex h-14 items-center justify-between border-b border-line bg-paper/95 px-4 backdrop-blur">
        {brand}
        <button
          type="button"
          className="-mr-2 flex size-10 cursor-pointer items-center justify-center rounded-lg text-ink hover:bg-wash"
          aria-label={open ? "Fechar menu" : "Abrir menu"}
          aria-expanded={open}
          onClick={() => setOpenAt(open ? null : pathname)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      {open && (
        <>
          <button type="button" aria-label="Fechar menu" className="fixed inset-0 top-14 bg-ink/20" onClick={() => setOpenAt(null)} />
          <div className="absolute inset-x-0 top-14 flex max-h-[calc(100dvh-3.5rem)] flex-col overflow-y-auto border-b border-line bg-paper px-3 py-3 shadow-lg [&_a]:py-3 [&_a]:text-[15px] [&_button]:py-3 [&_button]:text-[15px]">
            {children}
          </div>
        </>
      )}
    </div>
  );
}
