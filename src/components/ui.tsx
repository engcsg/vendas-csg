import Link from "next/link";
import { LISTING_STATUS_LABEL, type ListingStatus } from "@/lib/types";

export function PageHeader({ title, description, children, back }: { title: string; description?: string; children?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-1 inline-block text-xs text-muted hover:text-ink">
            ← {back.label}
          </Link>
        )}
        <h1 className="truncate text-[22px] font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-0.5 text-muted">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

const TONE = {
  neutral: "bg-wash text-muted",
  good: "bg-accent-soft text-accent",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  ai: "bg-ai-soft text-ai",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONE; children: React.ReactNode }) {
  return <span className={`badge ${TONE[tone]}`}>{children}</span>;
}

const LISTING_TONE: Record<ListingStatus, keyof typeof TONE> = {
  draft: "neutral",
  reviewing: "ai",
  reviewed: "ai",
  approved: "warn",
  publishing: "warn",
  active: "good",
  paused: "neutral",
  closed: "neutral",
  error: "bad",
};

export function ListingBadge({ status }: { status: ListingStatus }) {
  return <Badge tone={LISTING_TONE[status]}>{LISTING_STATUS_LABEL[status]}</Badge>;
}

const ORDER_LABEL: Record<string, [string, keyof typeof TONE]> = {
  paid: ["Pago", "good"],
  shipped: ["Enviado", "good"],
  delivered: ["Entregue", "good"],
  pending: ["Pendente", "warn"],
  cancelled: ["Cancelado", "bad"],
};

export function OrderBadge({ status }: { status: string }) {
  const [label, tone] = ORDER_LABEL[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 max-w-md text-muted">{children}</div>}
    </div>
  );
}

export function Tabs({ items, current }: { items: Array<{ href: string; label: string; key: string; count?: number }>; current: string }) {
  return (
    <nav className="mb-4 flex gap-1 overflow-x-auto">
      {items.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap ${current === t.key ? "bg-ink text-white" : "text-muted hover:bg-wash hover:text-ink"}`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 opacity-60">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}
