import { Bot, Boxes, LayoutDashboard, LogOut, Package, Settings, ShoppingCart, Tags, Workflow } from "lucide-react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MobileNav, NavLink } from "@/components/client";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { logout } from "../login/actions";

const NAV = [
  { href: "/", label: "Painel de vendas", icon: LayoutDashboard },
  { href: "/produtos", label: "Produtos", icon: Package },
  { href: "/anuncios", label: "Anúncios", icon: Tags },
  { href: "/pedidos", label: "Pedidos", icon: ShoppingCart },
  { href: "/estoque", label: "Estoque", icon: Boxes },
];
const NAV_AI = [
  { href: "/agente", label: "Agente de IA", icon: Bot },
  { href: "/fluxos", label: "Fluxos", icon: Workflow },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value)) redirect("/login");
  const nav = (
    <>
        <nav className="flex flex-col gap-0.5">
          {NAV.map((n) => (
            <NavLink key={n.href} href={n.href}>
              <n.icon size={16} strokeWidth={1.75} />
              {n.label}
            </NavLink>
          ))}
          <p className="mt-5 mb-1 px-2.5 text-[11px] font-medium tracking-wide text-faint uppercase">Automação</p>
          {NAV_AI.map((n) => (
            <NavLink key={n.href} href={n.href}>
              <n.icon size={16} strokeWidth={1.75} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-0.5">
          <NavLink href="/configuracoes">
            <Settings size={16} strokeWidth={1.75} />
            Configurações
          </NavLink>
          <form action={logout}>
            <button className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted hover:bg-wash hover:text-ink">
              <LogOut size={16} strokeWidth={1.75} />
              Sair
            </button>
          </form>
        </div>
    </>
  );
  const brand = (
    <div className="flex items-center gap-2.5">
      <span className="flex size-7 items-center justify-center rounded-lg bg-ink text-xs font-semibold text-white">V</span>
      <span className="font-semibold">Vendas CSG</span>
    </div>
  );
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <MobileNav brand={brand}>{nav}</MobileNav>
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-line px-3 py-4 lg:flex">
        <div className="mb-5 px-2">{brand}</div>
        {nav}
      </aside>
      <main className="min-w-0 flex-1 px-4 py-5 lg:px-8 lg:py-7">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
