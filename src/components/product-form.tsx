import { saveProductAction } from "@/app/actions";
import type { Attr, Product } from "@/lib/types";
import { ActionForm, AttrEditor, Field } from "./forms";

const money = (cents: number) => (cents ? (cents / 100).toFixed(2).replace(".", ",") : "");

export function ProductForm({ product, suggestedSku }: { product?: Product; suggestedSku?: string }) {
  const p = product;
  const attrs = p ? (JSON.parse(p.attributes_json) as Attr[]) : [];
  return (
    <ActionForm action={saveProductAction} submit={p ? "Salvar produto" : "Cadastrar produto"}>
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="flex flex-col gap-5">
        <section className="card p-5">
          <h2 className="mb-4 font-semibold">Identificação</h2>
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
            <Field label="Nome do produto" className="sm:col-span-4">
              <input name="name" required defaultValue={p?.name} className="input" placeholder="Ex.: Fone de ouvido Bluetooth" />
            </Field>
            <Field label="SKU" className="sm:col-span-2" hint={p ? undefined : "Deixe em branco para gerar."}>
              <input name="sku" defaultValue={p?.sku} placeholder={suggestedSku} className="input font-mono" />
            </Field>
            <Field label="Marca" className="sm:col-span-2">
              <input name="brand" defaultValue={p?.brand} className="input" />
            </Field>
            <Field label="Modelo" className="sm:col-span-2">
              <input name="model" defaultValue={p?.model} className="input" />
            </Field>
            <Field label="Código de barras (GTIN/EAN)" className="sm:col-span-2">
              <input name="gtin" defaultValue={p?.gtin} className="input font-mono" inputMode="numeric" />
            </Field>
            <Field label="Descrição" className="sm:col-span-6" hint="Escreva o que souber. O agente de IA melhora o texto na revisão do anúncio.">
              <textarea name="description" rows={5} defaultValue={p?.description} className="input" />
            </Field>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 font-semibold">Preço e estoque</h2>
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
            <Field label="Preço de venda (R$)" className="sm:col-span-2">
              <input name="price" required defaultValue={money(p?.price_cents ?? 0)} className="input num" inputMode="decimal" placeholder="0,00" />
            </Field>
            <Field label="Custo (R$)" className="sm:col-span-2" hint="Usado para estimar o lucro no painel.">
              <input name="cost" defaultValue={money(p?.cost_cents ?? 0)} className="input num" inputMode="decimal" placeholder="0,00" />
            </Field>
            <Field label="Condição" className="sm:col-span-2">
              <select name="condition" defaultValue={p?.condition ?? "new"} className="input">
                <option value="new">Novo</option>
                <option value="used">Usado</option>
              </select>
            </Field>
            <Field label="Estoque" className="sm:col-span-2">
              <input name="stock" type="number" min={0} defaultValue={p?.stock ?? 0} className="input num" />
            </Field>
            <Field label="Estoque mínimo" className="sm:col-span-2" hint="Abaixo disso o painel avisa.">
              <input name="min_stock" type="number" min={0} defaultValue={p?.min_stock ?? 0} className="input num" />
            </Field>
            <Field label="Garantia" className="sm:col-span-2">
              <input name="warranty" defaultValue={p?.warranty} className="input" placeholder="Ex.: 90 dias" />
            </Field>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 font-semibold">Envio</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Field label="Peso (g)">
              <input name="weight_g" type="number" min={0} defaultValue={p?.weight_g || ""} className="input num" />
            </Field>
            <Field label="Comprimento (cm)">
              <input name="length_cm" defaultValue={p?.length_cm || ""} className="input num" inputMode="decimal" />
            </Field>
            <Field label="Largura (cm)">
              <input name="width_cm" defaultValue={p?.width_cm || ""} className="input num" inputMode="decimal" />
            </Field>
            <Field label="Altura (cm)">
              <input name="height_cm" defaultValue={p?.height_cm || ""} className="input num" inputMode="decimal" />
            </Field>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="font-semibold">Características</h2>
          <p className="mt-0.5 mb-4 text-muted">Cor, voltagem, material e outros dados técnicos. A IA usa isto para preencher os atributos do anúncio.</p>
          <AttrEditor initial={attrs} />
        </section>

        <section className="card p-5">
          <h2 className="font-semibold">{p ? "Adicionar imagens" : "Imagens"}</h2>
          <p className="mt-0.5 mb-4 text-muted">JPG, PNG ou WebP, até 10 MB cada. A primeira vira a capa do anúncio.</p>
          <input type="file" name="images" multiple accept="image/jpeg,image/png,image/webp" className="text-[13px] file:mr-3 file:h-9 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-line file:bg-surface file:px-3.5 file:text-[13px] file:font-medium" />
        </section>
      </div>
    </ActionForm>
  );
}
