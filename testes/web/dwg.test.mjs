import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { dwgParaDxf } from "../../docs/app/dwg.js";

// amostra.dwg: 1 linha e o texto "Ø10", feita em DXF pelo ezdxf e passada a DWG (R2004) no CAD, sem dados de ninguém
const AMOSTRA = new URL("./amostra.dwg", import.meta.url);
const texto = b => Buffer.from(b).toString("latin1");   // o DXF de um DWG R2004 sai em cp1252

test("DWG vira DXF pelo LibreDWG", { skip: !fs.existsSync(AMOSTRA) && "sem testes/web/amostra.dwg" }, async () => {
  const dxf = await dwgParaDxf(new Uint8Array(fs.readFileSync(AMOSTRA)));
  assert.ok(dxf instanceof Uint8Array && dxf.length > 1000);
  const t = texto(dxf);
  assert.match(t, /\bSECTION\b/);
  assert.match(t, /\nLINE\r?\n/);
  assert.ok(t.includes("\xd810"), "o texto Ø10");
  assert.match(t, /EOF\s*$/);
});

test("arquivo que não é DWG volta null, e o próximo DWG ainda converte", async () => {
  assert.equal(await dwgParaDxf(new TextEncoder().encode("AC1018 isto não é um DWG".repeat(50))), null);
  assert.equal(await dwgParaDxf(new Uint8Array(0)), null);
  if (fs.existsSync(AMOSTRA)) assert.ok(await dwgParaDxf(new Uint8Array(fs.readFileSync(AMOSTRA))));
});
