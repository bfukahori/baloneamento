import test from "node:test";
import assert from "node:assert/strict";
import { A, acoes, casaAtalho, dicaDe, tratarTecla, lerAtalho, ligar, atualizarAcoes, agendarAcoes, executar, definirBloqueio } from "../../docs/app/acoes.js";

const tecla = (key, mod = {}, target = { tagName: "DIV" }) => {
  const ev = { key, target, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false, ...mod,
    defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  return ev;
};

test("Ctrl+Shift+S casa só com o evento certo", () => {
  assert.equal(casaAtalho("Ctrl+Shift+S", tecla("S", { ctrlKey: true, shiftKey: true })), true);
  assert.equal(casaAtalho("Ctrl+Shift+S", tecla("s", { ctrlKey: true })), false);
  assert.equal(casaAtalho("Ctrl+Shift+S", tecla("S", { shiftKey: true })), false);
  assert.equal(casaAtalho("Ctrl+Shift+S", tecla("S", { ctrlKey: true, shiftKey: true, altKey: true })), false);
  assert.equal(casaAtalho("Ctrl+S", tecla("s", { ctrlKey: true })), true);
  assert.equal(casaAtalho("PgUp", tecla("PageUp")), true);
  assert.equal(casaAtalho("Delete", tecla("Delete")), true);
  assert.deepEqual(lerAtalho("Ctrl++"), { ctrl: true, shift: false, alt: false, tecla: "+" });
});

test("tecla de uma letra não dispara com o foco num campo", () => {
  let vezes = 0;
  A("t_folha", { texto: "Folha inteira", icone: "fit-to-page-outline", atalho: "F", faz: () => vezes++ });
  for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) {
    const ev = tecla("f", {}, { tagName: tag });
    assert.equal(tratarTecla(ev), null);
    assert.equal(ev.defaultPrevented, false);
  }
  assert.equal(tratarTecla(tecla("f", {}, { tagName: "TD", closest: () => ({}) })), null); // célula em edição
  assert.equal(vezes, 0);
  const ev = tecla("f");
  assert.equal(tratarTecla(ev), "t_folha");
  assert.equal(ev.defaultPrevented, true);
  assert.equal(vezes, 1);
  assert.equal(tratarTecla(tecla("f", { repeat: true })), null); // segurar a tecla não repete
  assert.equal(vezes, 1);
});

test("Ctrl+S salva mesmo com o foco num campo; desabilitada não executa", () => {
  let salvou = 0, pode = false;
  A("t_salvar", { texto: "Salvar", icone: "content-save-outline", atalho: "Ctrl+S", faz: () => salvou++, ativo: () => pode });
  const ev = tecla("s", { ctrlKey: true });
  assert.equal(tratarTecla(ev), null);
  assert.equal(ev.defaultPrevented, true); // o navegador não abre o "salvar página"
  pode = true;
  assert.equal(tratarTecla(tecla("s", { ctrlKey: true }, { tagName: "INPUT" })), "t_salvar");
  assert.equal(salvou, 1);
  assert.equal(executar("t_salvar"), true);
  assert.equal(salvou, 2);
});

test("a dica sai com o atalho, como no programa", () => {
  A("t_abrir", { texto: "Abrir", icone: "folder-open-outline", atalho: "Ctrl+O", dica: "Abrir PDF, DWG, DXF ou imagem", faz() {} });
  assert.equal(dicaDe(acoes.t_abrir), "Abrir PDF, DWG, DXF ou imagem  (Ctrl+O)");
  A("t_renum", { texto: "Renumerar", icone: "sort-numeric-ascending", faz() {} });
  assert.equal(dicaDe(acoes.t_renum), "Renumerar");
  A("t_desf", { texto: "Desfazer", icone: "undo", atalho: "Ctrl+Z", faz() {} });
  assert.equal(dicaDe(acoes.t_desf), "Desfazer  (Ctrl+Z)");
  A("t_cfg", { texto: "Configurações", icone: "cog-outline", atalho: "Ctrl+,", futuro: true, faz() {} });
  assert.equal(dicaDe(acoes.t_cfg), "Chega na próxima etapa do site");
  assert.equal(tratarTecla(tecla(",", { ctrlKey: true })), null);
});

test("botões ligados recebem ativo e marcado a cada atualizarAcoes", () => {
  let ligado = false, visto = null;
  A("t_nav", { texto: "Navegador", icone: "map-outline", atalho: "N", faz: () => { ligado = !ligado; }, marcado: () => ligado });
  ligar("t_nav", a => { visto = { ativo: !a.ativo || a.ativo(), marcado: a.marcado() }; });
  assert.deepEqual(visto, { ativo: true, marcado: false });
  tratarTecla(tecla("n"));
  assert.deepEqual(visto, { ativo: true, marcado: true });
  ligado = false;
  atualizarAcoes();
  assert.equal(visto.marcado, false);
  A("t_nav", { texto: "Navegador (outro)" }); // completar a ação mantém os ligados
  assert.equal(acoes.t_nav.ligados.size, 1);
});

test("agendarAcoes: vários avisos seguidos = uma atualização; o executar no meio já vale por ela", async () => {
  let vezes = 0;
  A("t_conta", { texto: "Conta", icone: "plus", faz: () => { agendarAcoes(); agendarAcoes(); } });
  ligar("t_conta", () => { vezes++; });
  vezes = 0;
  agendarAcoes();
  agendarAcoes();
  agendarAcoes();
  assert.equal(vezes, 0);                 // ainda não: só no fim da tarefa
  await Promise.resolve();
  assert.equal(vezes, 1);
  vezes = 0;
  executar("t_conta");                    // faz agenda 2×, o executar atualiza na hora: a agendada não repete
  assert.equal(vezes, 1);
  await Promise.resolve();
  assert.equal(vezes, 1);
});

test("Ctrl+R com o Aguarde ou um diálogo na frente: não gira nem recarrega a página", () => {
  let giros = 0;
  A("t_girar", { texto: "Girar à direita", icone: "rotate-right", atalho: "Ctrl+R", faz: () => giros++ });
  definirBloqueio(() => true);
  try {
    const ev = tecla("r", { ctrlKey: true });
    assert.equal(tratarTecla(ev), null);
    assert.equal(ev.defaultPrevented, true);
    const campo = tecla("a", { ctrlKey: true }, { tagName: "INPUT" });     // Ctrl+A no campo do diálogo é do campo
    A("t_tudo2", { texto: "Selecionar tudo", icone: "select-all", atalho: "Ctrl+A", faz() {} });
    assert.equal(tratarTecla(campo), null);
    assert.equal(campo.defaultPrevented, false);
    const f = tecla("f");                                                   // tecla sem Ctrl: o navegador segue com ela
    assert.equal(tratarTecla(f), null);
    assert.equal(f.defaultPrevented, false);
  } finally {
    definirBloqueio(() => false);
  }
  assert.equal(giros, 0);
  assert.equal(tratarTecla(tecla("r", { ctrlKey: true })), "t_girar");
  assert.equal(giros, 1);
});
