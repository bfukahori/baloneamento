import test from "node:test";
import assert from "node:assert/strict";
import { impressaoDigital, usarBanco, abrirBanco, guardaNoNavegador, lerProjeto, gravarProjeto, listarRecentes, lembrarRecente,
  limparRecentes, MAX_RECENTE, ligarProjetos, acompanhar, acompanhando, guardarAgora } from "../../docs/app/projetos.js";
import { estado, reiniciar, mudou, voltar, dadosDoProjeto, restaurarProjeto, projetoValido, PASSOS_GUARDADOS }
  from "../../docs/app/estado.js";
import { novoHistorico, guardar, recorte } from "../../docs/app/historico.js";
import { saidaValida } from "../../docs/app/salvar.js";

/* IndexedDB falso em memória, só o que o projetos.js usa: open (com upgrade), transaction, objectStore com get, getAll,
   put, delete e clear. Cada transação trabalha numa cópia e só grava no fim; passando da cota (bytes do JSON, Blob pelo
   tamanho), ela é desfeita com QuotaExceededError, como no navegador. */
function idbFalso(limite = {}) {   // limite.cota (bytes) é lida a cada gravação: o teste pode mudar no meio
  const bancos = new Map();
  const copiar = v => (v instanceof Blob || v == null || typeof v !== "object" ? v
    : Array.isArray(v) ? v.map(copiar) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copiar(x)])));
  const tamanho = stores => [...stores.values()].reduce((t, s) => t + [...s.dados.values()].reduce((u, v) =>
    u + JSON.stringify(v, (k, x) => (x instanceof Blob ? "#".repeat(x.size) : x)).length, 0), 0);
  const pedido = result => ({ readyState: "done", result });

  function conexao(b) {
    return {
      objectStoreNames: { contains: n => b.stores.has(n) },
      createObjectStore(n, { keyPath } = {}) { b.stores.set(n, { keyPath, dados: new Map() }); },
      close() {},
      transaction(nomes, modo) {
        const copia = new Map([...b.stores].map(([n, s]) => [n, { keyPath: s.keyPath, dados: new Map(s.dados) }]));
        const t = { error: null, oncomplete: null, onerror: null, onabort: null };
        t.objectStore = n => {
          if (![nomes].flat().includes(n)) throw new Error(`store fora da transação: ${n}`);
          const s = copia.get(n), escrever = () => { if (modo !== "readwrite") throw new Error("transação só de leitura"); };
          return {
            get: k => pedido(copiar(s.dados.get(k))),
            getAll: () => pedido([...s.dados.values()].map(copiar)),
            getAllKeys: () => pedido([...s.dados.keys()]),
            put: (v, k) => { escrever(); s.dados.set(s.keyPath ? v[s.keyPath] : k, copiar(v)); return pedido(k); },
            delete: k => { escrever(); s.dados.delete(k); return pedido(undefined); },
            clear: () => { escrever(); s.dados.clear(); return pedido(undefined); },
          };
        };
        setTimeout(() => {
          if (modo === "readwrite" && tamanho(copia) > (limite.cota ?? Infinity)) {
            t.error = Object.assign(new Error("cota cheia"), { name: "QuotaExceededError" });
            return t.onabort?.();
          }
          if (modo === "readwrite") b.stores = copia;
          t.oncomplete?.();
        });
        return t;
      },
    };
  }

  return {
    bancos,
    open(nome, versao) {
      const p = { result: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      setTimeout(() => {
        let b = bancos.get(nome);
        if (!b) bancos.set(nome, b = { versao: 0, stores: new Map() });
        p.result = conexao(b);
        if (versao > b.versao) { b.versao = versao; p.onupgradeneeded?.(); }
        p.onsuccess?.();
      });
      return p;
    },
  };
}

const recente = (chave, tamanho = 10) => ({ chave, nome: `${chave}.pdf`, tamanho, arquivo: new Blob(["x".repeat(tamanho)]) });

test("impressão digital: SHA-256 do conteúdo, em hexa", async () => {
  assert.equal(await impressaoDigital(new TextEncoder().encode("abc")),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(await impressaoDigital(new ArrayBuffer(0)), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

test("grava e lê o projeto pela impressão digital", async () => {
  usarBanco(idbFalso());
  assert.equal(guardaNoNavegador(), false);              // ainda não abriu
  assert.ok(await abrirBanco());
  assert.equal(guardaNoNavegador(), true);
  const dados = { nome: "a.pdf", proximo: 3, baloes: [{ id: 1, n: 1, pag: 0, x: 10, y: 20 }], historico: { pilha: ["{}"], i: 0 } };
  assert.equal(await gravarProjeto("k1", dados), true);
  assert.deepEqual(await lerProjeto("k1"), dados);
  assert.equal(await lerProjeto("outro"), null);
  dados.proximo = 9;                                     // gravar de novo troca
  await gravarProjeto("k1", dados);
  assert.equal((await lerProjeto("k1")).proximo, 9);
});

test("recentes cortados em qtd_recentes, sem apagar o projeto de quem saiu", async () => {
  usarBanco(idbFalso());
  for (const k of ["a", "b", "c", "d"]) {
    await gravarProjeto(k, { nome: k });
    assert.equal(await lembrarRecente(recente(k), 3), true);
  }
  assert.deepEqual((await listarRecentes()).map(r => r.chave), ["d", "c", "b"]);   // do mais novo ao mais velho
  assert.deepEqual(await lerProjeto("a"), { nome: "a" });                          // o projeto do que saiu fica
  await lembrarRecente(recente("b"), 3);                                           // abrir de novo sobe, sem repetir
  const lista = await listarRecentes();
  assert.deepEqual(lista.map(r => r.chave), ["b", "d", "c"]);
  assert.equal(lista[0].nome, "b.pdf");
  assert.ok(lista[0].arquivo instanceof Blob && lista[0].arquivo.size === 10 && lista[0].quando > 0);
  await lembrarRecente(recente("e"), 1);                                           // a quantidade diminuiu
  assert.deepEqual((await listarRecentes()).map(r => r.chave), ["e"]);
  assert.equal(await lembrarRecente(recente("f"), 0), false);                      // 0 = sem recentes
  assert.deepEqual(await listarRecentes(), []);
  await lembrarRecente(recente("g"), 5);
  await limparRecentes();
  assert.deepEqual(await listarRecentes(), []);
  assert.deepEqual(await lerProjeto("d"), { nome: "d" });
});

test("arquivo acima de 50 MB não vira recente", async () => {
  usarBanco(idbFalso());
  await lembrarRecente(recente("a"), 10);
  assert.equal(await lembrarRecente({ ...recente("grande"), tamanho: MAX_RECENTE + 1 }, 10), false);
  assert.deepEqual((await listarRecentes()).map(r => r.chave), ["a"]);
});

test("cota cheia: apaga os recentes mais velhos e tenta de novo uma vez", async () => {
  usarBanco(idbFalso({ cota: 4000 }));
  for (const k of ["a", "b", "c", "d"]) await lembrarRecente(recente(k, 900), 10);   // ~3,8 kB
  assert.equal(await gravarProjeto("p", { texto: "y".repeat(1500) }), true);
  assert.deepEqual((await listarRecentes()).map(r => r.chave), ["d", "c"]);          // a metade mais velha saiu
  assert.equal(await gravarProjeto("q", { texto: "y".repeat(5000) }), false);         // nem assim cabe
  assert.deepEqual((await listarRecentes()).map(r => r.chave), ["d"]);
  assert.equal(await lerProjeto("q"), null);
});

test("sem IndexedDB (janela anônima, bloqueio): nada fica guardado e nada quebra", async () => {
  for (const idb of [null, { open() { throw new Error("SecurityError"); } },
    { open() { const p = {}; setTimeout(() => p.onerror?.({ preventDefault() {} })); return p; } }]) {
    usarBanco(idb);
    assert.equal(await abrirBanco(), null);
    assert.equal(guardaNoNavegador(), false);
    assert.equal(await lerProjeto("k"), null);
    assert.equal(await gravarProjeto("k", {}), false);
    assert.equal(await lembrarRecente(recente("a"), 10), false);
    assert.deepEqual(await listarRecentes(), []);
    await limparRecentes();
  }
});

test("histórico guardado: no máximo os passos mais novos, com o atual dentro", () => {
  const h = novoHistorico();
  for (let k = 0; k < 8; k++) guardar(h, String(k));
  assert.deepEqual(recorte(h, 10), { pilha: ["0", "1", "2", "3", "4", "5", "6", "7"], i: 7 });
  assert.deepEqual(recorte(h, 3), { pilha: ["5", "6", "7"], i: 2 });
  h.i = 4;                                                // desfeito até o 5º passo: o refazer vai junto até onde cabe
  assert.deepEqual(recorte(h, 3), { pilha: ["4", "5", "6"], i: 0 });
  h.i = 6;
  assert.deepEqual(recorte(h, 3), { pilha: ["5", "6", "7"], i: 1 });
});

test("projeto do estado: volta balões, zonas, estilo, rotação, próximo, saída e o desfazer", () => {
  reiniciar("a.pdf", [[600, 400], [600, 400]]);
  estado.baloes.push({ id: 1, n: 1, pag: 0, x: 10, y: 10, px: 20, py: 20 });
  mudou();
  estado.zonas.push({ n: 1, pag: 1, rect: [0, 0, 100, 100] });
  estado.rotacao = { 1: 90 };
  estado.estilo.cor = "#ff0000";
  mudou();
  estado.baloes.push({ id: 2, n: 2, pag: 1, x: 30, y: 30, px: 40, py: 40 });
  estado.proximo = 3;
  mudou();
  estado.saida = { formato: "pdf", folhas: "todas", dpi: 300, qualidade: 92, nome: "a - BALONEADO" };
  const dados = dadosDoProjeto();
  assert.equal(dados.nome, "a.pdf");
  assert.equal(dados.historico.pilha.length, 4);
  assert.equal(dados.historico.i, 3);
  assert.ok(dados.quando > 0);

  reiniciar("a.pdf", [[600, 400], [600, 400]]);
  const n = restaurarProjeto(JSON.parse(JSON.stringify(dados)));
  assert.equal(n, 2);
  assert.deepEqual(estado.baloes.map(d => d.n), [1, 2]);
  assert.deepEqual(estado.zonas, [{ n: 1, pag: 1, rect: [0, 0, 100, 100] }]);
  assert.deepEqual(estado.rotacao, { 1: 90 });
  assert.equal(estado.estilo.cor, "#ff0000");
  assert.equal(estado.proximo, 3);
  assert.equal(estado.saida.nome, "a - BALONEADO");
  assert.equal(estado.alterado, false);
  assert.ok(voltar(-1));                                  // o desfazer continua de onde parou
  assert.deepEqual(estado.baloes.map(d => d.n), [1]);
  assert.ok(voltar(-1) && voltar(-1));
  assert.deepEqual(estado.baloes, []);
  assert.equal(voltar(-1), false);
  assert.ok(voltar(1) && voltar(1) && voltar(1));
  assert.deepEqual(estado.baloes.map(d => d.n), [1, 2]);

  reiniciar("a.pdf", [[600, 400]]);                       // o que cai fora das folhas fica de fora
  assert.equal(restaurarProjeto({ ...dados, rotacao: {} }), 1);
  assert.deepEqual(estado.zonas, []);
  reiniciar();
});

test(`histórico grande: o projeto leva os últimos ${PASSOS_GUARDADOS} passos`, () => {
  reiniciar("a.pdf", [[600, 400]]);
  for (let k = 1; k <= 150; k++) {
    estado.baloes.push({ id: k, n: k, pag: 0, x: k, y: k, px: k, py: k });
    mudou();
  }
  const dados = dadosDoProjeto();
  assert.equal(dados.historico.pilha.length, PASSOS_GUARDADOS);
  assert.equal(dados.historico.i, PASSOS_GUARDADOS - 1);
  reiniciar("a.pdf", [[600, 400]]);
  restaurarProjeto(dados);
  let passos = 0;
  while (voltar(-1)) passos++;
  assert.equal(passos, PASSOS_GUARDADOS - 1);
  assert.equal(estado.baloes.length, 150 - PASSOS_GUARDADOS + 1);
  reiniciar();
});

test("gravação sozinha: 1 s depois do último mudou, ou já ao fechar; falha avisada uma vez", async t => {
  const idb = idbFalso();
  usarBanco(idb);
  let falhas = 0;
  ligarProjetos(() => falhas++);
  t.after(() => acompanhar(null));
  reiniciar("a.pdf", [[600, 400]]);
  acompanhar("k");
  estado.baloes.push({ id: 1, n: 1, pag: 0, x: 1, y: 1, px: 2, py: 2 });
  mudou();
  assert.equal(await lerProjeto("k"), null);              // ainda não: espera 1 s
  assert.equal(await guardarAgora(), true);               // fechar: grava já
  assert.deepEqual((await lerProjeto("k")).baloes.map(d => d.n), [1]);
  estado.baloes.push({ id: 2, n: 2, pag: 0, x: 3, y: 3, px: 4, py: 4 });
  mudou();
  await new Promise(r => setTimeout(r, 1150));
  assert.deepEqual((await lerProjeto("k")).baloes.map(d => d.n), [1, 2]);
  assert.equal(await guardarAgora(), true);               // nada marcado: nada a fazer

  const limite = { cota: 10 };
  usarBanco(idbFalso(limite));                            // o navegador recusa
  await abrirBanco();
  acompanhar("k");
  assert.equal(acompanhando(), true);
  assert.equal(guardaNoNavegador(), true);
  for (let k = 0; k < 2; k++) {
    mudou();
    assert.equal(await guardarAgora(), false);
  }
  await new Promise(r => setTimeout(r, 0));
  assert.equal(falhas, 1);
  assert.equal(guardaNoNavegador(), false);               // falhou: o Fechar pergunta com qualquer mudança
  limite.cota = Infinity;                                 // abriu espaço: a próxima gravação passa
  mudou();
  assert.equal(await guardarAgora(), true);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(guardaNoNavegador(), true);
  acompanhar(null);
  assert.equal(acompanhando(), false);
  reiniciar();
});

test("banco preso: bloqueado ou sem resposta, desiste (null) e o abrir segue", async () => {
  usarBanco({ open() { const p = {}; setTimeout(() => p.onblocked?.()); return p; } });
  assert.equal(await abrirBanco(), null);
  let fechou = false;                                     // sem resposta: 3 s; a resposta atrasada é fechada e ignorada
  usarBanco({ open() { const p = {}; setTimeout(() => { p.result = { close() { fechou = true; } }; p.onsuccess?.(); }, 3300); return p; } });
  const t0 = Date.now();
  assert.equal(await abrirBanco(), null);
  assert.ok(Date.now() - t0 >= 2900 && Date.now() - t0 < 3250);
  await new Promise(r => setTimeout(r, 400));
  assert.equal(fechou, true);
  assert.equal(guardaNoNavegador(), false);
});

test("outra aba com banco mais novo: este fecha e reabre no próximo uso", async () => {
  usarBanco(idbFalso());
  const db = await abrirBanco();
  await gravarProjeto("k", { nome: "a" });
  db.onversionchange();
  assert.equal(guardaNoNavegador(), false);
  const outro = await abrirBanco();
  assert.ok(outro && outro !== db);
  assert.equal(guardaNoNavegador(), true);
  assert.deepEqual(await lerProjeto("k"), { nome: "a" });
});

test("projeto guardado estragado ou de outro formato não é reaberto (o desenho abre limpo)", () => {
  reiniciar("a.pdf", [[600, 400]]);
  estado.baloes.push({ id: 1, n: 1, pag: 0, x: 10, y: 10, px: 20, py: 20 });
  estado.zonas.push({ n: 1, pag: 0, rect: [0, 0, 100, 100] });
  mudou();
  const bom = JSON.parse(JSON.stringify(dadosDoProjeto()));
  assert.equal(projetoValido(bom), true);
  assert.equal(projetoValido({ baloes: [] }), true);       // mínimo: sem histórico
  const ruins = [null, "texto", [], {}, { baloes: "x" }, { ...bom, baloes: [{ n: 1, pag: "0", x: 1, y: 1 }] },
    { ...bom, baloes: [{ n: 1, pag: 0, x: null, y: 1 }] }, { ...bom, zonas: [{ n: 1, pag: 0, rect: [0, 0, 1] }] },
    { ...bom, rotacao: { 0: "90" } }, { ...bom, estilo: [] }, { ...bom, proximo: "3" },
    { ...bom, historico: { pilha: ["{nao é json"], i: 0 } }, { ...bom, historico: { pilha: bom.historico.pilha, i: 9 } },
    { ...bom, historico: { pilha: [JSON.stringify({ b: [{ n: 1 }] })], i: 0 } }, { ...bom, historico: [] }];
  for (const p of ruins) assert.equal(projetoValido(p), false, JSON.stringify(p)?.slice(0, 80));
  assert.equal(projetoValido({ ...bom, saida: "x" }), true);   // saída estragada não recusa o projeto (o app tira só ela)
  const antes = JSON.stringify(estado.baloes);
  for (const p of ruins) projetoValido(p);                 // conferir não mexe no estado
  assert.equal(JSON.stringify(estado.baloes), antes);
  reiniciar();
});

test("último Salvar guardado: só serve com formato conhecido, folhas e nome", () => {
  const boa = { formato: "pdf", folhas: "todas", dpi: 300, qualidade: 92, nome: "a - BALONEADO" };
  assert.equal(saidaValida(boa), true);
  assert.equal(saidaValida({ formato: "xlsx", folhas: "baloes", nome: "a - COTAS" }), true);
  for (const ruim of [null, "pdf", [], { ...boa, formato: "doc" }, { ...boa, formato: "constructor" }, { ...boa, folhas: "duas" },
    { ...boa, folhas: undefined }, { ...boa, nome: "" }, { ...boa, nome: 3 }, { ...boa, dpi: "300" }, { ...boa, qualidade: NaN }])
    assert.equal(saidaValida(ruim), false, JSON.stringify(ruim));
});

test("cota cheia por causa dos projetos: depois dos recentes, saem os projetos mais velhos (nunca o aberto)", async t => {
  const limite = {};
  usarBanco(idbFalso(limite));
  t.after(() => acompanhar(null));
  for (const [k, q] of [["velho", 1], ["medio", 2], ["aberto", 3], ["novo", 4]]) await gravarProjeto(k, { quando: q, texto: "y".repeat(900) });
  await lembrarRecente(recente("r", 100), 10);
  acompanhar("aberto");
  limite.cota = 4200;
  assert.equal(await gravarProjeto("aberto", { quando: 5, texto: "y".repeat(1700) }), true);
  assert.deepEqual(await listarRecentes(), []);                              // 1º saem os recentes
  assert.equal(await lerProjeto("velho"), null);                             // depois a metade mais velha dos outros
  assert.equal(await lerProjeto("medio"), null);                             // (2 de 3)
  assert.ok(await lerProjeto("novo"));
  assert.equal((await lerProjeto("aberto")).quando, 5);
  assert.equal(await gravarProjeto("aberto", { quando: 6, texto: "y".repeat(9000) }), false);   // nem assim cabe
  assert.equal((await lerProjeto("aberto")).quando, 5);                     // o aberto nunca é apagado
});
