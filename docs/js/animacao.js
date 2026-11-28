// Roteiro animado: conforme a página desce, os balões aparecem um a um, as setas se desenham até a cota
// e a tabela se preenche. Os dados (posições e cotas) vêm de animacao-dados.js, gerado pelo próprio programa.
(function () {
  var roteiro = document.getElementById("roteiro");
  if (!roteiro || typeof DADOS === "undefined") return;
  var svg = document.getElementById("folha-svg");
  var grupo = document.getElementById("folha-baloes");
  var corpo = document.getElementById("tabela-corpo");
  var NS = "http://www.w3.org/2000/svg";
  var VERMELHO = "#d00000";
  var W = DADOS.largura, H = DADOS.altura, N = DADOS.baloes.length;
  var calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // textos no idioma da página (TEXTOS vem da própria página; sem ele, português)
  var TXT = window.TEXTOS || {}, BASE = window.BASE || "", SEP = TXT.__sep || ",";
  function T(s, campos) {
    var t = TXT[s] || s;
    for (var k in campos || {}) t = t.split("{" + k + "}").join(campos[k]);
    return t;
  }
  function num(v) { return v ? String(v).replace(",", SEP) : "–"; }

  function el(nome, attrs, pai) {
    var e = document.createElementNS(NS, nome);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (pai) pai.appendChild(e);
    return e;
  }

  var partes = DADOS.baloes.map(function (b) {
    var g = el("g", {}, grupo);
    var a = b.linha[0], z = b.linha[1];
    var comp = Math.hypot(z[0] - a[0], z[1] - a[1]);
    var linha = el("line", { x1: a[0], y1: a[1], x2: z[0], y2: z[1], stroke: VERMELHO, "stroke-width": b.lw,
                             "stroke-linecap": "round", "stroke-dasharray": comp, "stroke-dashoffset": comp }, g);
    var ponta = el("polygon", { points: b.ponta.map(function (p) { return p.join(","); }).join(" "), fill: VERMELHO, opacity: 0 }, g);
    var balao = el("g", { transform: "translate(" + b.c[0] + " " + b.c[1] + ") scale(0)" }, g);
    if (b.pts) {
      el("polygon", { points: b.pts.map(function (p) { return (p[0] - b.c[0]) + "," + (p[1] - b.c[1]); }).join(" "),
                      fill: "#fff", stroke: VERMELHO, "stroke-width": b.lw, "stroke-linejoin": "round" }, balao);
    } else {
      el("circle", { r: b.r, fill: "#fff", stroke: VERMELHO, "stroke-width": b.lw }, balao);
    }
    var t = el("text", { "text-anchor": "middle", "dominant-baseline": "central", fill: VERMELHO,
                         "font-family": "Arial, sans-serif", "font-weight": "700", "font-size": b.fs }, balao);
    t.textContent = b.n;
    var tr = document.createElement("tr");
    tr.innerHTML = "<td>" + b.n + "</td><td>" + b.cota + (b.especial ? " <em>CC</em>" : "") + "</td><td class='lim'>" +
                   num(b.min) + "</td><td class='lim'>" + num(b.max) + "</td>";
    corpo.appendChild(tr);
    return { b: b, comp: comp, linha: linha, ponta: ponta, balao: balao, linhaTabela: tr };
  });

  var etapas = [
    { ate: 0.08, titulo: "Abra o desenho.", texto: "PDF com várias folhas, DWG, DXF ou imagem. O desenho do cliente abre como está." },
    { ate: 0.78, titulo: "Clique no vazio.<br>Clique na cota.", texto: "O primeiro clique põe o balão com o próximo número. O segundo fixa a ponta da seta exatamente na cota." },
    { ate: 0.9, titulo: "A cota vira linha.", texto: "Quando o PDF tem o texto da cota, ela vai sozinha para a tabela — com mínimo e máximo calculados." },
    { ate: 1.01, titulo: "Pronto para medir.", texto: "Salve o desenho baloneado e a lista de cotas em Excel, com colunas de medição e resultado OK/NOK." }
  ].map(function (e, i, todas) {
    return { ate: e.ate, rotulo: T("{i} de {n}", { i: i + 1, n: todas.length }), titulo: T(e.titulo), texto: T(e.texto) };
  });
  var rotulo = document.getElementById("etapa-rotulo"), titulo = document.getElementById("etapa-titulo"),
      texto = document.getElementById("etapa-texto"), barra = document.getElementById("etapa-barra"),
      contador = document.getElementById("etapa-contador"), selos = document.getElementById("selos"),
      folha = document.getElementById("folha-quadro");
  var etapaAtual = -1;

  // filme: com os quadros renderizados no Blender (js/filme-dados.js), a folha em SVG dá lugar a um canvas em tela
  // cheia que avança quadro a quadro com a rolagem — o balão nasce no filme no mesmo ponto em que entra na tabela
  var filme = null;
  if (window.FILME && FILME.quadros) {
    var palco = document.getElementById("como");
    var tela = document.createElement("canvas");
    tela.className = "filme";
    tela.setAttribute("aria-hidden", "true");
    palco.insertBefore(tela, palco.firstChild);
    roteiro.classList.add("com-filme");
    filme = { tela: tela, ctx: tela.getContext("2d"), imgs: [], pronto: [], atual: -1, alvo: 1 };
    // carrega um a cada 16 quadros primeiro (o filme já anda, aos saltos) e vai preenchendo os vãos
    var fila = [], visto = {};
    [16, 8, 4, 2, 1].forEach(function (s) {
      for (var q = 1; q <= FILME.quadros; q += s) if (!visto[q]) { visto[q] = 1; fila.push(q); }
    });
    var carrega = function () {
      var q = fila.shift();
      if (!q) return;
      var img = new Image();
      img.onload = function () { filme.pronto[q] = true; if (Math.abs(q - filme.alvo) < Math.abs(filme.atual - filme.alvo)) pinta(); carrega(); };
      img.onerror = carrega;
      img.src = BASE + FILME.pasta + "f" + ("00" + q).slice(-3) + "." + FILME.ext;
      filme.imgs[q] = img;
    };
    for (var k = 0; k < 6; k++) carrega();
    var ajusta = function () {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      tela.width = Math.round(window.innerWidth * dpr);
      tela.height = Math.round(window.innerHeight * dpr);
      filme.atual = -1;
      pinta();
    };
    window.addEventListener("resize", ajusta);
    setTimeout(ajusta, 0);
  }

  function pinta() {  // desenha o quadro carregado mais perto do alvo, cobrindo a tela como um vídeo
    var q = filme.alvo, achado = 0;
    for (var d = 0; d < FILME.quadros && !achado; d++) {
      if (filme.pronto[q - d]) achado = q - d;
      else if (filme.pronto[q + d]) achado = q + d;
    }
    if (!achado || achado === filme.atual) return;
    filme.atual = achado;
    var img = filme.imgs[achado], W = filme.tela.width, H = filme.tela.height;
    var e = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * e, h = img.naturalHeight * e;
    filme.ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  }

  function quadroDoFilme(P) {  // mesmas fatias do roteiro: abertura, um balão por fatia, folha inteira no fim
    var I = FILME.inicio, F = FILME.inicio + N * FILME.passo, Q = FILME.quadros;
    var q = P < 0.08 ? 1 + (I - 1) * P / 0.08 : P < 0.76 ? I + (F - I) * (P - 0.08) / 0.68 : F + (Q - F) * limita((P - 0.76) / 0.24);
    return Math.max(1, Math.min(Q, Math.round(q)));
  }

  function limita(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function suave(v) { v = limita(v); return v * v * (3 - 2 * v); }

  function desenha(P) {
    var e = 0;
    while (P > etapas[e].ate && e < etapas.length - 1) e++;
    if (e !== etapaAtual) {
      etapaAtual = e;
      rotulo.textContent = etapas[e].rotulo;
      titulo.innerHTML = etapas[e].titulo;
      texto.textContent = etapas[e].texto;
      titulo.parentNode.classList.remove("troca"); void titulo.offsetWidth; titulo.parentNode.classList.add("troca");
    }
    barra.style.transform = "scaleX(" + limita(P) + ")";
    folha.style.opacity = 0.25 + 0.75 * suave(P / 0.06);
    folha.style.transform = "translateY(" + (1 - suave(P / 0.06)) * 30 + "px)";

    // balões: cada um tem a sua fatia da etapa 2 — balão cresce, seta se desenha, ponta e linha da tabela aparecem
    var ini = 0.08, fim = 0.76, fatia = (fim - ini) / N, ativo = null, feitos = 0;
    partes.forEach(function (p, i) {
      var t = limita((P - ini - i * fatia) / fatia);
      var s = suave(t / 0.35);
      p.balao.setAttribute("transform", "translate(" + p.b.c[0] + " " + p.b.c[1] + ") scale(" + (s * (1 + 0.25 * Math.sin(Math.PI * s))) + ")");
      p.linha.setAttribute("stroke-dashoffset", p.comp * (1 - suave((t - 0.35) / 0.5)));
      var fim = filme ? suave((t - 0.4) / 0.12) : suave((t - 0.85) / 0.15);  // no filme a seta termina na metade da fatia
      p.ponta.setAttribute("opacity", fim);
      p.linhaTabela.style.opacity = fim;
      p.linhaTabela.style.transform = "translateX(" + (1 - fim) * 14 + "px)";
      if (t > 0 && t < 1) ativo = p;
      if (t >= 1) feitos++;
    });
    contador.textContent = feitos ? T("Balão {i} de {n}", { i: Math.min(feitos + (ativo ? 1 : 0), N), n: N }) : "";
    roteiro.classList.toggle("limites", P > 0.78);
    selos.style.opacity = suave((P - 0.9) / 0.06);

    // câmera: aproxima o balão da vez e volta para a folha inteira no fim
    var zoom = 1 + 0.55 * suave((P - 0.06) / 0.06) * (1 - suave((P - 0.74) / 0.06));
    var alvo = ativo ? ativo.b.c : (feitos >= N ? [W / 2, H / 2] : partes[0].b.c);
    var vw = W / zoom, vh = H / zoom;
    var x = Math.max(0, Math.min(W - vw, alvo[0] - vw / 2)), y = Math.max(0, Math.min(H - vh, alvo[1] - vh / 2));
    var falta = Math.abs(x - camera.x) + Math.abs(y - camera.y) + Math.abs(vw - camera.w);
    camera.x += (x - camera.x) * 0.18; camera.y += (y - camera.y) * 0.18; camera.w += (vw - camera.w) * 0.18; camera.h += (vh - camera.h) * 0.18;
    svg.setAttribute("viewBox", camera.x + " " + camera.y + " " + camera.w + " " + camera.h);
    if (filme) { filme.alvo = quadroDoFilme(P); pinta(); }
    return falta > 0.5;  // true enquanto a câmera ainda está indo para o lugar
  }

  var camera = { x: 0, y: 0, w: W, h: H }, progresso = 0, pedido = false, fixo = false;
  function mede() {
    if (fixo) return;
    var r = roteiro.getBoundingClientRect();
    var total = roteiro.offsetHeight - window.innerHeight;
    progresso = calmo ? 1 : limita(-r.top / (total || 1));
  }
  function quadro() {
    if (desenha(progresso)) requestAnimationFrame(quadro);  // segue até a câmera se acomodar
    else pedido = false;
  }
  function aoRolar() { mede(); if (!pedido) { pedido = true; requestAnimationFrame(quadro); } }
  // mostra o roteiro num ponto fixo (0 a 1), sem rolar a página — usado para conferir a animação
  window.mostrarRoteiro = function (P) { fixo = true; progresso = P; for (var k = 0; k < 60; k++) desenha(P); };
  window.addEventListener("scroll", aoRolar, { passive: true });
  window.addEventListener("resize", aoRolar);
  mede();
  for (var k = 0; k < 40; k++) desenha(progresso);  // estado inicial já acomodado
})();
