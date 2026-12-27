"use client";

import { useState } from "react";

const START = 4;
const CHANNELS = [
  { name: "Mercado Livre", first: true },
  { name: "Canal 2", first: false },
  { name: "Canal 3", first: false },
];

function Mug() {
  return (
    <svg viewBox="0 0 96 96" className="size-16 shrink-0 sm:size-24" aria-hidden="true">
      <rect width="96" height="96" rx="14" fill="#cde7da" />
      <path d="M62 38h7a11 11 0 0 1 0 22h-7" fill="none" stroke="#0e3b2e" strokeWidth="6" />
      <path d="M24 28h40v32a12 12 0 0 1-12 12H36a12 12 0 0 1-12-12Z" fill="#fff" stroke="#0e3b2e" strokeWidth="4" strokeLinejoin="round" />
      <path d="M24 28h40" stroke="#ff8b4a" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

/** Demonstração da regra de estoque central: uma venda baixa o saldo em todos os canais; zerou, pausa. */
export function StockDemo() {
  const [stock, setStock] = useState(START);
  const [changes, setChanges] = useState(0);
  const change = (next: number) => {
    setStock(next);
    setChanges((n) => n + 1);
  };
  return (
    <div>
      <div className="rounded-2xl bg-white p-5 sm:p-6">
        <div className="flex items-center gap-4 sm:gap-5">
          <Mug />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Caneca esmaltada 350&nbsp;ml</p>
            <p className="num whitespace-nowrap text-muted">R$ 39,90</p>
          </div>
          <p className="text-right">
            <span className="num block font-display text-4xl leading-none text-pine sm:text-5xl">{stock}</span>
            <span className="text-sm text-muted">em estoque</span>
          </p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => change(stock - 1)}
            disabled={stock === 0}
            className="h-11 cursor-pointer rounded-lg bg-pine font-medium text-white hover:bg-accent disabled:cursor-not-allowed disabled:bg-wash disabled:text-muted"
          >
            Simular venda
          </button>
          <button
            type="button"
            onClick={() => change(START)}
            disabled={stock === START}
            className="h-11 cursor-pointer rounded-lg border border-pine/30 font-medium text-pine hover:bg-mist disabled:cursor-not-allowed disabled:border-line disabled:text-muted"
          >
            Repor estoque
          </button>
        </div>
      </div>

      <ul className="grid grid-cols-3 gap-2.5 px-2 sm:gap-5 sm:px-6">
        {CHANNELS.map((c) => (
          <li key={c.name}>
            <div key={changes} className={changes ? "tag-swing" : undefined}>
              <span className="mx-auto block h-12 w-0.5 bg-pine" />
              <div className="relative -mt-2 aspect-[100/128]">
                <svg viewBox="0 0 100 128" className="absolute inset-0 size-full" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    d="M41 3.5a13 13 0 0 1 18 0l34 31.5a14 14 0 0 1 5 10.5V116a12 12 0 0 1-12 12H14a12 12 0 0 1-12-12V45.5a14 14 0 0 1 5-10.5ZM50 11a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"
                    fill={stock === 0 ? "#a9c9b9" : c.first ? "#ff8b4a" : "#ffffff"}
                  />
                </svg>
                <div className="absolute inset-x-0 top-[29%] bottom-[6%] sm:top-[31%] sm:bottom-[8%] flex flex-col items-center justify-between text-center text-pine">
                  <span className="px-1 text-[11px] leading-[1.1] min-[360px]:text-xs font-medium sm:text-sm">{c.name}</span>
                  <span className="num font-display text-2xl leading-none min-[360px]:text-3xl sm:text-4xl">{stock}</span>
                  <span className="text-[11px] min-[360px]:text-xs sm:text-sm">{stock === 0 ? "Pausado" : "À venda"}</span>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p role="status" className="sr-only">
        {changes > 0 && (stock === 0 ? "Estoque zerado. Anúncios pausados em todos os canais." : `${stock} em estoque em todos os canais.`)}
      </p>
      <p className="mt-5 text-sm text-pine/80">Exemplo ilustrativo. O Mercado Livre é o primeiro canal, ainda em integração. Os outros virão depois.</p>
    </div>
  );
}
