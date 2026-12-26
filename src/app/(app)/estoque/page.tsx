import Link from "next/link";
import { adjustStockAction } from "@/app/actions";
import { ActionForm, Field } from "@/components/forms";
import { PageHeader } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { listProducts, listStockMovements } from "@/lib/store";

export default function EstoquePage() {
  const products = listProducts({ status: "active" });
  const movements = listStockMovements(80);
  const low = products.filter((p) => p.stock <= p.min_stock);
  return (
    <>
      <PageHeader title="Estoque" description="Um estoque só por produto. Cada mudança vai para todos os anúncios publicados." />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] items-start gap-6">
        <div className="flex flex-col gap-6">
          <section className="card overflow-x-auto">
            <h2 className="px-4 pt-4 pb-2 font-semibold">Saldo por produto</h2>
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className="th">Produto</th>
                  <th className="th">SKU</th>
                  <th className="th text-right">Mínimo</th>
                  <th className="th text-right">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="td">
                      <Link href={`/produtos/${p.id}`} className="font-medium hover:underline">
                        {p.name}
                      </Link>
                    </td>
                    <td className="td font-mono text-xs text-muted">{p.sku}</td>
                    <td className="td num text-right text-muted">{p.min_stock}</td>
                    <td className={`td num text-right font-medium ${p.stock <= p.min_stock ? "text-bad" : ""}`}>{p.stock}</td>
                  </tr>
                ))}
                {products.length === 0 && (
                  <tr>
                    <td className="td text-muted" colSpan={4}>
                      Nenhum produto cadastrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          <section className="card overflow-x-auto">
            <h2 className="px-4 pt-4 pb-2 font-semibold">Movimentações</h2>
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className="th">Data</th>
                  <th className="th">Produto</th>
                  <th className="th">Motivo</th>
                  <th className="th text-right">Qtd.</th>
                  <th className="th text-right">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="td num text-muted">{dateTime(m.created_at)}</td>
                    <td className="td">{m.product_name}</td>
                    <td className="td text-muted">
                      {m.reason}
                      {m.ref && <span className="ml-1.5 font-mono text-xs text-faint">{m.ref}</span>}
                    </td>
                    <td className={`td num text-right font-medium ${m.delta < 0 ? "text-bad" : "text-accent"}`}>{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                    <td className="td num text-right">{m.balance}</td>
                  </tr>
                ))}
                {movements.length === 0 && (
                  <tr>
                    <td className="td text-muted" colSpan={5}>
                      Nenhuma movimentação.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </div>
        <aside className="flex flex-col gap-5">
          <section className="card p-5">
            <h2 className="mb-4 font-semibold">Lançar entrada ou saída</h2>
            <ActionForm action={adjustStockAction} submit="Lançar">
              <div className="flex flex-col gap-4">
                <Field label="Produto">
                  <select name="product_id" className="input" required defaultValue="">
                    <option value="" disabled>
                      Escolha
                    </option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.stock})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Quantidade" hint="Positivo para entrada, negativo para saída.">
                  <input name="delta" type="number" required className="input num" placeholder="Ex.: 10 ou -2" />
                </Field>
                <Field label="Motivo">
                  <input name="reason" className="input" placeholder="Ex.: Reposição do fornecedor" />
                </Field>
              </div>
            </ActionForm>
          </section>
          {low.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-2 font-semibold">Repor</h2>
              <ul className="flex flex-col gap-1.5">
                {low.map((p) => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <span className="truncate">{p.name}</span>
                    <span className="num font-medium text-bad">{p.stock}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
