// `node --test testes/web/` chega aqui (o "main" do package.json): carrega todos os *.test.mjs da pasta.
import fs from "fs";
for (const nome of fs.readdirSync(new URL(".", import.meta.url)).filter(n => n.endsWith(".test.mjs")).sort())
  await import(new URL(nome, import.meta.url));
