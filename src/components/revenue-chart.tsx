"use client";

import { useState } from "react";

type Point = { day: string; revenue: number; orders: number };

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function niceMax(v: number) {
  if (v <= 0) return 100;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

/** Faturamento por dia: uma série, uma cor, barras finas com base no zero e dica ao passar o mouse. */
export function RevenueChart({ data }: { data: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760;
  const H = 220;
  const pad = { l: 56, r: 8, t: 12, b: 24 };
  const max = niceMax(Math.max(...data.map((d) => d.revenue)));
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const slot = iw / data.length;
  const bw = Math.max(2, Math.min(28, slot - 2));
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const labelEvery = Math.ceil(data.length / 8);
  const h = hover !== null ? data[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Faturamento por dia" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--color-line)" strokeDasharray={f ? "3 3" : undefined} />
            <text x={pad.l - 8} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="var(--color-faint)">
              {(max * f).toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 })}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * slot + (slot - bw) / 2;
          const top = y(d.revenue);
          const height = pad.t + ih - top;
          const r = Math.min(4, bw / 2, height);
          return (
            <g key={d.day}>
              {height > 0 && (
                <path
                  d={`M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${pad.t + ih} Z`}
                  fill="var(--color-accent)"
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              )}
              {i % labelEvery === 0 && (
                <text x={pad.l + i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--color-faint)">
                  {short(d.day)}
                </text>
              )}
              {/* Área de toque maior que a barra. */}
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md"
          style={{ left: `${((pad.l + hover * slot + slot / 2) / W) * 100}%` }}
        >
          <p className="text-muted">{short(h.day)}</p>
          <p className="num font-semibold">{brl(h.revenue)}</p>
          <p className="num text-muted">{h.orders} pedido(s)</p>
        </div>
      )}
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer">Ver como tabela</summary>
        <table className="mt-2 w-full max-w-sm">
          <tbody>
            {data.map((d) => (
              <tr key={d.day}>
                <td className="py-0.5">{short(d.day)}</td>
                <td className="num py-0.5 text-right">{d.orders}</td>
                <td className="num py-0.5 text-right">{brl(d.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
