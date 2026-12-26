import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { meliAuthUrl, newPkce } from "@/lib/marketplaces/mercadolivre";

export async function GET() {
  if (!config.meliAppId || !config.meliClientSecret) {
    return NextResponse.redirect(`${config.appUrl}/configuracoes?erro=${encodeURIComponent("Defina MELI_APP_ID e MELI_CLIENT_SECRET no .env do servidor.")}`);
  }
  const state = crypto.randomBytes(16).toString("hex");
  const pkce = newPkce();
  const jar = await cookies();
  const opts = { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/" } as const;
  jar.set("meli_oauth_state", state, opts);
  jar.set("meli_oauth_verifier", pkce.verifier, opts);
  return NextResponse.redirect(meliAuthUrl(state, pkce.challenge));
}
