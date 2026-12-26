import fs from "node:fs";
import path from "node:path";
import { uploadsDir } from "@/lib/services/listings";

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

export async function GET(_req: Request, ctx: RouteContext<"/uploads/[file]">) {
  const { file } = await ctx.params;
  // basename impede sair da pasta de uploads com "../".
  const name = path.basename(file);
  const type = TYPES[path.extname(name)];
  const full = path.join(uploadsDir(), name);
  if (!type || !fs.existsSync(full)) return new Response("Não encontrado", { status: 404 });
  return new Response(new Uint8Array(fs.readFileSync(full)), { headers: { "content-type": type, "cache-control": "private, max-age=86400" } });
}
