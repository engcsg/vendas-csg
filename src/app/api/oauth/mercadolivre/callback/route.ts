import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/lib/config";
import { logActivity } from "@/lib/events";
import { exchangeCode, meliMe } from "@/lib/marketplaces/mercadolivre";
import { upsertAccount } from "@/lib/store";

export async function GET(req: NextRequest) {
  const back = (msg: string, ok = false) => NextResponse.redirect(`${config.appUrl}/configuracoes?${ok ? "ok" : "erro"}=${encodeURIComponent(msg)}`);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const jar = await cookies();
  const expected = jar.get("meli_oauth_state")?.value;
  const verifier = jar.get("meli_oauth_verifier")?.value;
  jar.delete("meli_oauth_state");
  jar.delete("meli_oauth_verifier");
  if (!code) return back(req.nextUrl.searchParams.get("error_description") || "O Mercado Livre não autorizou a conexão.");
  // O state amarra o retorno ao pedido que saiu deste navegador (proteção contra CSRF).
  if (!state || !expected || state !== expected || !verifier) return back("Retorno do Mercado Livre inválido. Tente conectar de novo.");
  try {
    const token = await exchangeCode(code, verifier);
    const me = await meliMe(token.access_token);
    upsertAccount({
      marketplace: "mercadolivre",
      nickname: me.nickname,
      external_user_id: String(me.id),
      access_token: token.access_token,
      refresh_token: token.refresh_token,
      expires_at: Date.now() + token.expires_in * 1000,
      meta: { tags: me.tags ?? [], site_id: me.site_id },
    });
    logActivity("account", "Conta do Mercado Livre conectada", me.nickname, "/configuracoes");
    return back(`Conta ${me.nickname} conectada.`, true);
  } catch (err) {
    return back(err instanceof Error ? err.message : "Falha ao conectar.");
  }
}
