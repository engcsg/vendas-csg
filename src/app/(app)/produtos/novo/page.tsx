import { ProductForm } from "@/components/product-form";
import { PageHeader } from "@/components/ui";
import { nextSku } from "@/lib/store";

export default function NovoProdutoPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Cadastrar produto" back={{ href: "/produtos", label: "Produtos" }} />
      <ProductForm suggestedSku={nextSku()} />
    </div>
  );
}
