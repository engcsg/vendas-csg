import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { meliAuthUrl } from "@/lib/marketplaces/mercadolivre";

export async function GET() {
  if (!config.meliAppId || !config.meliClientSecret) {
    return NextResponse.redirect(`${config.appUrl}/configuracoes?erro=${encodeURIComponent("Defina MELI_APP_ID e MELI_CLIENT_SECRET no .env do servidor.")}`);
  }
  const state = crypto.randomBytes(16).toString("hex");
  (await cookies()).set("meli_oauth_state", state, { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/" });
  return NextResponse.redirect(meliAuthUrl(state));
}
