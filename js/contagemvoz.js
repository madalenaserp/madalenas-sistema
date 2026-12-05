// Contagem de produtos por voz: a parte que pensa (sem tela), para poder ser testada.
// - entender("dez pães de queijo")  -> { qtd: 10, termo: "paes queijo", ... }
// - buscar(indice, termo)           -> produtos do cadastro do Guappo que combinam, do melhor para o pior
// - porCodigo(indice, "789...")     -> produto(s) pelo código de barras ou pelo código do Guappo
// - lerCatalogo(texto)              -> lê a lista de Mercadorias copiada/exportada do Guappo (CSV, planilha colada)
// - montarListaGuappo(contagens)    -> saldos por produto e por local, prontos para o "Ajuste de inventário"
// Nada aqui grava em lugar nenhum.

export const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Deixa o texto simples: minúsculo, sem acento, "1,5L" vira "1.5 l", sem pontuação.
export function normalizar(t) {
  let s = semAcento(t);
  s = s.replace(/(?<![\d.])(\d{1,3})\.(\d{3})(?![\d.])/g, "$1$2");   // "1.000" (como o Chrome escreve mil) vira 1000
  s = s.replace(/(\d)[,.](\d)/g, "$1.$2");
  s = s.replace(/(\d)([a-z])/g, "$1 $2").replace(/([a-z])(\d)/g, "$1 $2");
  s = s.replace(/[^a-z0-9.\s]/g, " ");
  s = s.replace(/(^|[^0-9])\.+/g, "$1 ").replace(/\.+($|[^0-9])/g, " $1");
  return s.replace(/\s+/g, " ").trim();
}

/* ---------- Números falados ---------- */
const UNID = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16, dezessete: 17, dezassete: 17, dezoito: 18, dezenove: 19, dezanove: 19 };
const DEZ = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CEN = { cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900 };
const classe = (t) => (t in CEN ? 3 : t in DEZ ? 2 : t in UNID ? 1 : t === "mil" ? 4 : 0);
const ehDigitos = (t) => /^\d+(\.\d+)?$/.test(t);
const ehMeio = (t) => t === "meio" || t === "meia";
const ehDuzia = (t) => t === "duzia" || t === "duzias";

// Lê um número que começa na posição i. Devolve { valor, fim, duzia } ou null.
export function lerNumero(tokens, i) {
  const t0 = tokens[i];
  if (t0 === undefined) return null;
  let valor, j = i, duzia = false;
  if (ehDigitos(t0)) { valor = parseFloat(t0); j = i + 1; }
  else if (ehMeio(t0)) {
    if (ehDuzia(tokens[i + 1])) return { valor: 6, fim: i + 2, duzia: true };
    return { valor: 0.5, fim: i + 1, duzia: false };
  } else if (ehDuzia(t0)) return { valor: 12, fim: i + 1, duzia: true };
  else if (classe(t0)) {
    let acc = 0, cur = 0, ultima = 5;
    while (j < tokens.length) {
      let t = tokens[j];
      if (t === "e" && j > i && classe(tokens[j + 1]) && classe(tokens[j + 1]) !== 4) { j++; t = tokens[j]; }
      const c = classe(t);
      if (!c) break;
      if (c === 4) { if (ultima === 4) break; acc += (cur || 1) * 1000; cur = 0; ultima = 4; j++; continue; }
      if (c >= ultima && ultima !== 5 && ultima !== 4) break;   // "dois cinco" não é 7; "vinte trinta" também não
      cur += t in CEN ? CEN[t] : t in DEZ ? DEZ[t] : UNID[t];
      ultima = c; j++;
    }
    if (j === i) return null;
    valor = acc + cur;
  } else return null;
  // "dois e meio", "2 e meia"
  if (tokens[j] === "e" && ehMeio(tokens[j + 1]) && !ehDuzia(tokens[j + 2])) { valor += 0.5; j += 2; }
  if (ehDuzia(tokens[j])) { valor *= 12; duzia = true; j++; }
  return { valor, fim: j, duzia };
}

/* ---------- Entender a frase ---------- */
const ENCHIMENTO = new Set(["quantidade", "quantidades", "sao", "tem", "temos", "tenho", "total", "ha", "tinha", "contei", "contagem"]);
const EMBALAGEM = new Set(["caixa", "caixas", "fardo", "fardos", "pacote", "pacotes", "saco", "sacos", "bandeja", "bandejas", "cartela", "cartelas", "pote", "potes", "lata", "latas", "garrafa", "garrafas", "unidade", "unidades", "un", "pecas", "peca"]);
const MEDIDA = { kg: "kg", quilo: "kg", quilos: "kg", quilograma: "kg", quilogramas: "kg", kilo: "kg", kilos: "kg", g: "g", grama: "g", gramas: "g",
  l: "l", litro: "l", litros: "l", ml: "ml", mililitro: "ml", mililitros: "ml" };
// Só estes contam como "caixa/pacote..." (aviso). "unidade(s)" não precisa de aviso.
const SO_UNIDADE = new Set(["unidade", "unidades", "un", "pecas", "peca"]);

export function entender(frase) {
  const bruto = String(frase ?? "").trim();
  let t = normalizar(bruto).split(" ").filter(Boolean);
  let codigo = "";
  if (t[0] === "codigo" && /^\d+$/.test(t[1] || "")) { codigo = t[1]; t = t.slice(2); }
  t = t.filter((x) => !ENCHIMENTO.has(x));
  let qtd = null, duzia = false, unidadeFalada = "";
  let resto = t;
  // 1) quantidade no começo: "dez pão de queijo", "dois kg de açúcar", "uma caixa de ovos"
  const ini = lerNumero(t, 0);
  if (ini) {
    qtd = ini.valor; duzia = ini.duzia; resto = t.slice(ini.fim);
    const prox = resto[0];
    if (prox && EMBALAGEM.has(prox)) { if (!SO_UNIDADE.has(prox)) unidadeFalada = prox; resto = resto.slice(1); }
    else if (prox && MEDIDA[prox]) { unidadeFalada = MEDIDA[prox]; resto = resto.slice(1); }
  } else {
    // 2) quantidade no fim: "pão de queijo dez", "ovo caixa dez"
    for (let i = 0; i < t.length; i++) {
      const r = lerNumero(t, i);
      // "ovo caixa dez" (número no fim) ou "açúcar cinco quilos" (número e unidade no fim)
      const ult = t[t.length - 1];
      const unidadeNoFim = r && r.fim === t.length - 1 && i > 0 && (MEDIDA[ult] || (EMBALAGEM.has(ult) && !SO_UNIDADE.has(ult)));
      if (r && (r.fim === t.length || unidadeNoFim)) {
        qtd = r.valor; duzia = r.duzia; resto = t.slice(0, i);
        if (unidadeNoFim) unidadeFalada = MEDIDA[ult] || ult;
        const ant = resto[resto.length - 1];
        if (ant && EMBALAGEM.has(ant)) { if (!SO_UNIDADE.has(ant)) unidadeFalada = ant; resto = resto.slice(0, -1); }
        break;
      }
    }
  }
  return { bruto, codigo, qtd, duzia, unidadeFalada, termo: resto.join(" ") };
}

// Compra sem nota falada: "dez quilos de tomate, 85 reais, Ceasa" -> { qtd: 10, unidadeFalada: "kg", termo: "tomate", total: 85, onde: "Ceasa" }
// (total = o que foi pago por tudo; onde = Ceasa, Feira, Atacado... se foi dito). Nada aqui grava.
const ONDE = { ceasa: "Ceasa", feira: "Feira", atacado: "Atacado", atacadao: "Atacado", mercado: "Outro", fornecedor: "Fornecedor" };
const LIGACAO = new Set(["por", "pago", "paguei", "custou", "na", "no", "em", "da", "do", "de", "a"]);
export function entenderCompra(frase) {
  let t = normalizar(frase).split(" ").filter(Boolean);
  let total = null, onde = "";
  // lugar da compra
  const k = t.findIndex((x) => x in ONDE);
  if (k >= 0) { onde = ONDE[t[k]]; t.splice(k, 1); if (LIGACAO.has(t[k - 1])) t.splice(k - 1, 1); }
  // valor: "85 reais", "oitenta e cinco reais", "r$ 85,50"
  const r = t.findIndex((x) => x === "reais" || x === "real" || x === "conto" || x === "contos");
  let porUnidade = false;
  const tiraValor = (i, fim, valor) => {
    total = valor;
    // "e 50 centavos" e "o quilo / cada" logo depois do valor
    if (t[fim] === "e") { const c = lerNumero(t, fim + 1); if (c && /^centavo/.test(t[c.fim] || "")) { total += c.valor / 100; fim = c.fim + 1; } }
    const prox = t.slice(fim, fim + 3).join(" ");
    const m = /^(cada|(?:o|a|por|no|na) (?:quilo|quilos|kg|litro|litros|unidade|un|pacote|caixa|saco|maco|duzia))/.exec(prox);
    if (m) { porUnidade = true; fim += m[1] === "cada" ? 1 : 2; }
    if (LIGACAO.has(t[i - 1])) i -= 1;
    t.splice(i, fim - i);
  };
  if (r > 0) {
    for (let i = 0; i < r; i++) { const n = lerNumero(t, i); if (n && n.fim === r) { tiraValor(i, r + 1, n.valor); break; } }
  } else {
    const rs = t.findIndex((x, i) => x === "r" && lerNumero(t, i + 1));
    if (rs >= 0) { const n = lerNumero(t, rs + 1); tiraValor(rs, n.fim, n.valor); }
  }
  while (t.length && LIGACAO.has(t[t.length - 1]) && t[t.length - 1] !== "de") t.pop();
  const e = entender(t.join(" "));
  if (porUnidade && total != null && e.qtd > 0) total = Math.round(total * e.qtd * 100) / 100;   // "8 reais o quilo" x 10 quilos
  return { bruto: String(frase ?? "").trim(), qtd: e.qtd, duzia: e.duzia, unidadeFalada: e.unidadeFalada, termo: e.termo, total, onde, porUnidade };
}

// Avisos para a pessoa conferir antes de entrar na lista (quando há aviso, nada entra sozinho).
export function avisosDoItem(e, produto, qtd) {
  const av = [];
  const u = semAcento(produto?.u || "un");
  if (e?.duzia) av.push(`Você falou "dúzia": ficou ${fmt(qtd)} unidades.`);
  if (e?.unidadeFalada && !MEDIDA[e.unidadeFalada] && !["kg", "g", "l", "ml"].includes(e.unidadeFalada))
    av.push(`Você falou "${e.unidadeFalada}": confira se a quantidade é em unidades (o Guappo conta em ${produto?.u || "UN"}).`);
  const medida = ["kg", "g", "l", "ml"].includes(e?.unidadeFalada) ? e.unidadeFalada : "";
  if (medida && !(u.startsWith(medida[0]))) av.push(`Você falou "${medida}", mas o Guappo conta este produto em ${produto?.u || "UN"}.`);
  if (qtd >= 100) av.push("Quantidade alta: confira se é isso mesmo.");
  const emUnidade = !u || /^(un|und|unid|pc|pct|cx)/.test(u);
  if (emUnidade && Number.isFinite(qtd) && qtd % 1 !== 0) av.push("Quantidade quebrada, mas este produto é contado em unidade inteira.");
  return av;
}
export const fmt = (v) => String(Math.round(Number(v) * 1000) / 1000).replace(".", ",");

/* ---------- Procurar no cadastro ---------- */
const PARADAS = new Set(["de", "da", "do", "das", "dos", "e", "o", "a", "os", "as", "um", "uma"]);
const SINONIMO = { litro: "l", litros: "l", lt: "l", lts: "l", mililitros: "ml", mililitro: "ml", quilo: "kg", quilos: "kg", kilo: "kg", kilos: "kg", gramas: "g", grama: "g", gr: "g", und: "un", unid: "un", c: "com", s: "sem" };
const NUM_PALAVRA = { dois: "2", duas: "2", tres: "3", quatro: "4", cinco: "5", seis: "6", sete: "7", oito: "8", nove: "9", dez: "10", meio: "0.5", meia: "0.5" };
function radical(t) {
  if (t.length > 3) { t = t.replace(/(ae|oe)s$/, "ao"); if (t.length > 3) t = t.replace(/s$/, ""); }
  return t;
}
export function tokensBusca(texto) {
  return normalizar(texto).split(" ").filter(Boolean)
    .map((x) => SINONIMO[x] || NUM_PALAVRA[x] || x)
    .filter((x) => !PARADAS.has(x))
    .map(radical);
}
function distancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let k = 1; k <= b.length; k++) cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function casa(q, p) {
  if (q === p) return 1;
  if (/\d/.test(q) || /\d/.test(p)) return 0;                      // número tem que ser igual (500 não é 1.5)
  if (q.length >= 3 && p.length >= 3 && (p.startsWith(q) || q.startsWith(p))) return 0.9;
  const max = q.length >= 8 ? 2 : q.length >= 5 ? 1 : 0;
  if (max && distancia(q, p, max) <= max) return 0.8;
  return 0;
}
export function indexar(itens) {
  return (itens || []).map((p) => ({ ...p, tk: tokensBusca(p.n), sc: soZeros(p.c), sb: soZeros(p.b) }));
}
const soZeros = (v) => String(v ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");

// Devolve [{ p, score, exato }] do melhor para o pior (no máximo `limite`).
export function buscar(indice, termo, limite = 5) {
  const q = tokensBusca(termo);
  if (!q.length) return [];
  const out = [];
  for (const p of indice) {
    const usados = new Set();
    let soma = 0;
    for (const x of q) {
      let melhor = 0, onde = -1;
      p.tk.forEach((y, k) => { const m = casa(x, y); if (m > melhor) { melhor = m; onde = k; } });
      if (melhor > 0) usados.add(onde);
      soma += melhor;
    }
    const base = soma / q.length;
    if (base < 0.5) continue;
    const sobra = p.tk.length - usados.size;
    let score = base * Math.max(0.8, 1 - 0.04 * sobra);
    // "sem gás" não pode casar com "com gás" (e o contrário)
    if ((q.includes("sem") && p.tk.includes("com") && !p.tk.includes("sem")) || (q.includes("com") && p.tk.includes("sem") && !p.tk.includes("com"))) score *= 0.6;
    out.push({ p, score, base, sobra, exato: base === 1 && sobra === 0 });
  }
  out.sort((a, b) => b.score - a.score || a.p.n.length - b.p.n.length);
  return out.slice(0, limite);
}
export const chaveFala = (termo) => tokensBusca(termo).join(" ");
// Escolhe sozinho? Devolve a posição do escolhido em `achados`, ou -1 se a pessoa precisa escolher.
// `memoria`: { "agua com gas 1.5 l": "168" } o que a equipe já escolheu antes para a mesma fala (o sistema aprende).
export function decidir(achados, memoria = {}, termo = "") {
  if (!achados.length) return -1;
  const lembrado = memoria[chaveFala(termo)];
  if (lembrado) { const i = achados.findIndex((x) => x.p.c === lembrado); if (i >= 0) return i; }
  const [a, b] = achados;
  if (!b) return a.base >= 0.9 ? 0 : -1;                                   // único candidato: só se casou quase tudo
  if (a.exato && (b.base < 1 || b.sobra - a.sobra >= 2)) return 0;        // nome igual ao falado e o 2º é bem diferente ou bem maior
  if (a.base >= 0.9 && a.score - b.score >= 0.15) return 0;
  return -1;
}
// Código de barras ou código do Guappo. Pode devolver mais de um (cadastros repetidos).
export function porCodigo(indice, codigo) {
  const k = soZeros(codigo);
  if (!k) return [];
  return indice.filter((p) => (p.sc && p.sc === k) || (p.sb && p.sb === k));
}
export const pareceCodigo = (t) => /^\d{6,14}$/.test(String(t ?? "").replace(/\s/g, ""));

/* ---------- Ler a lista de Mercadorias do Guappo ---------- */
function separar(texto) {
  const primeira = texto.split(/\r?\n/).find((l) => l.trim()) || "";
  const cont = (c) => primeira.split(c).length - 1;
  const sep = [["\t", cont("\t")], [";", cont(";")], [",", cont(",")]].sort((a, b) => b[1] - a[1])[0];
  return sep[1] > 0 ? sep[0] : ";";
}
function linhas(texto, sep) {
  const rows = []; let row = [], cel = "", asp = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (asp) { if (ch === '"') { if (texto[i + 1] === '"') { cel += '"'; i++; } else asp = false; } else cel += ch; }
    else if (ch === '"') asp = true;
    else if (ch === sep) { row.push(cel); cel = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && texto[i + 1] === "\n") i++; row.push(cel); cel = ""; if (row.some((c) => c.trim())) rows.push(row); row = []; }
    else cel += ch;
  }
  row.push(cel); if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}
const COLUNAS = {
  c: ["codigo", "cod", "codigointerno", "codproduto", "codigodoproduto", "id"],
  n: ["descricao", "nome", "produto", "mercadoria", "descricaodoproduto", "descricaodamercadoria"],
  b: ["ref", "referencia", "gtin", "ean", "codigodebarras", "codbarras", "codigobarras", "barras", "cean"],
  u: ["un", "unidade", "unid", "und", "unidadedemedida"],
};
export function lerCatalogo(texto) {
  const t = String(texto ?? "").replace(/^﻿/, "");
  const rows = linhas(t, separar(t));
  if (rows.length < 2) return { itens: [], erro: "Não achei linhas de produtos. Cole a lista com a linha de títulos (Código, Descrição, Ref.)." };
  const cab = rows[0].map((h) => semAcento(h).replace(/[^a-z0-9]/g, ""));
  const col = {};
  for (const [k, nomes] of Object.entries(COLUNAS)) { const i = cab.findIndex((h) => nomes.includes(h)); if (i >= 0) col[k] = i; }
  if (col.n === undefined || col.c === undefined)
    return { itens: [], erro: `Não achei as colunas Código e Descrição. Títulos que vi: ${rows[0].map((h) => h.trim()).filter(Boolean).join(" | ") || "(nenhum)"}.` };
  const itens = [], vistos = new Set(); let repetidos = 0, semNome = 0;
  for (const r of rows.slice(1)) {
    const c = String(r[col.c] ?? "").trim(), n = String(r[col.n] ?? "").trim().replace(/\s+/g, " ");
    if (!n) { semNome++; continue; }
    if (!c) { semNome++; continue; }
    if (vistos.has(c)) { repetidos++; continue; }
    vistos.add(c);
    const it = { c, n };
    const b = col.b !== undefined ? String(r[col.b] ?? "").trim() : ""; if (b) it.b = b;
    const u = col.u !== undefined ? String(r[col.u] ?? "").trim() : ""; if (u) it.u = u;
    itens.push(it);
  }
  const mesmoBarras = new Map();
  for (const it of itens) if (it.b) mesmoBarras.set(it.b, (mesmoBarras.get(it.b) || 0) + 1);
  const barrasRepetidos = [...mesmoBarras.values()].filter((v) => v > 1).length;
  return { itens, repetidos, semNome, barrasRepetidos, temBarras: col.b !== undefined, temUnidade: col.u !== undefined };
}

/* ---------- Lista para o Guappo ---------- */
// contagens: sessões salvas e NÃO canceladas: { local, criadoEm, registradoPor, itens:[{c,n,b,u,qtd}] }.
// Para cada produto e local vale a contagem MAIS RECENTE.
export function montarListaGuappo(contagens, locais = ["Panificadora", "Confeitaria"]) {
  const g = new Map();
  const ordem = [...contagens].sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm)));
  for (const s of ordem) {
    for (const it of s.itens || []) {
      const k = it.c ? `c:${it.c}` : `n:${normalizar(it.n)}`;
      const x = g.get(k) || { c: it.c || "", n: it.n, b: it.b || "", u: it.u || "", foraDoCadastro: !it.c, por: {}, quando: {} };
      if (it.b && !x.b) x.b = it.b;
      x.por[s.local] = Number(it.qtd);
      x.quando[s.local] = s.criadoEm;
      g.set(k, x);
    }
  }
  const lista = [...g.values()].map((x) => {
    const contados = locais.filter((l) => x.por[l] !== undefined);
    const total = contados.reduce((t, l) => t + x.por[l], 0);
    const obs = [x.foraDoCadastro ? "fora do cadastro: sem código do Guappo" : "",
      contados.length && contados.length < locais.length ? `contado só em ${contados.join(" e ")}` : ""].filter(Boolean).join("; ");
    const quando = contados.map((l) => x.quando[l]).sort().pop() || "";
    return { ...x, total: Math.round(total * 1000) / 1000, quandoUltima: quando, obs };
  });
  lista.sort((a, b) => a.n.localeCompare(b.n, "pt-BR"));
  return lista;
}
