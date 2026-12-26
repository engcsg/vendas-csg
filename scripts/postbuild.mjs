// O build "standalone" do Next não leva os arquivos estáticos junto.
// Copia para que `node .next/standalone/server.js` sirva o app completo.
import fs from "node:fs";

const out = ".next/standalone";
if (fs.existsSync(out)) {
  fs.cpSync(".next/static", `${out}/.next/static`, { recursive: true });
  if (fs.existsSync("public")) fs.cpSync("public", `${out}/public`, { recursive: true });
}
