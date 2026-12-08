// Leitura das notas das empresas (Comprovante de VENDA do Guappo) com o Claude, no servidor.
// A chave fica no Secret Manager (ANTHROPIC_API_KEY); o celular nunca vê a chave.
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
admin.initializeApp();
const Anthropic = require("@anthropic-ai/sdk").default;

const CHAVE = defineSecret("ANTHROPIC_API_KEY");

// O que a IA devolve (sempre neste formato).
const FORMATO = {
  type: "object",
  additionalProperties: false,
  required: ["itens", "total", "numero", "emissao", "escrito", "empresa", "cnpj"],
  properties: {
    itens: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["descricao", "qtd", "kg", "preco", "total"],
        properties: {
          descricao: { type: "string" },
          qtd: { type: "number" },
          kg: { type: "boolean" },
          preco: { type: "number" },
          total: { type: "number" },
        },
      },
    },
    total: { type: "number" },
    numero: { type: "string" },
    emissao: { type: "string" },
    escrito: { type: "string" },
    empresa: { type: "string" },
    cnpj: { type: "string" },
  },
};

const instrucao = (empresas) => `Esta é a foto de um "Comprovante de VENDA" impresso (bobina 80mm) da padaria Madalena's, vendido a prazo para uma empresa. A foto pode estar torta, de lado, escura ou com sombra.
Leia TODOS os itens da tabela de produtos. Cada item tem uma linha "número código DESCRIÇÃO" (ex.: "002 173 BOLO PISCINA ESPECIAL": tire o número do item e o código, fica "BOLO PISCINA ESPECIAL") e embaixo "QTDE UN|KG x VALOR UNITÁRIO ... VALOR TOTAL".
Para cada item: descricao (sem número nem código), qtd ("10,000 UN" = 10; "0,520 KG" = 0.52), kg (true se a unidade é KG), preco (valor unitário), total (valor total do item).
Leia também: total ("VALOR TOTAL R$"), numero (o número depois de "Numero:"), emissao (data de "Emissão:" como AAAA-MM-DD; se for 01/01/0001 deixe ""), cnpj (só os dígitos do CNPJ do CONSUMIDOR, não o da padaria 55612496000146; "" se não houver).
Em escrito, copie o que estiver ESCRITO À MÃO (data, nome da empresa, setor como MAUÁ ou BASE, nome de quem retirou), ou "".
Em empresa, escolha desta lista a empresa da nota, pelo nome do CONSUMIDOR impresso ou pelo escrito à mão, ou "": ${empresas.join(", ")}. "CONSUMIDOR NÃO IDENTIFICADO" é normal (ex.: Secretaria da Prefeitura, Cliente Bruno): aí vale o escrito à mão.
Confira: a soma dos totais dos itens deve dar o VALOR TOTAL. Se um número estiver borrado, use a conta (qtd x preço) para decidir.`;

exports.lerNota = onCall(
  { region: "southamerica-east1", secrets: [CHAVE], timeoutSeconds: 60, memory: "512MiB", maxInstances: 5 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Entre no sistema primeiro.");
    const { foto, empresas } = req.data || {};
    const m = typeof foto === "string" && foto.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!m) throw new HttpsError("invalid-argument", "Foto inválida.");
    if (m[2].length > 4_000_000) throw new HttpsError("invalid-argument", "Foto grande demais.");
    const lista = Array.isArray(empresas) ? empresas.filter((e) => typeof e === "string").slice(0, 40) : [];

    const claude = new Anthropic({ apiKey: CHAVE.value(), timeout: 45_000, maxRetries: 1 });
    const t0 = Date.now();
    const r = await claude.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: FORMATO } },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } },
          { type: "text", text: instrucao(lista) },
        ],
      }],
    }).catch((e) => {
      console.error("Claude", e?.status, e?.message);
      throw new HttpsError("unavailable", `Leitura falhou (${e?.status || "rede"}).`);
    });
    if (r.stop_reason === "refusal") throw new HttpsError("failed-precondition", "A IA não leu esta foto.");
    const texto = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    let x;
    try { x = JSON.parse(texto); } catch { throw new HttpsError("internal", "Resposta da IA incompleta."); }
    console.log("lerNota", { ms: Date.now() - t0, entrada: r.usage?.input_tokens, saida: r.usage?.output_tokens, itens: x.itens?.length });
    // De quem é o CNPJ impresso na nota? A conta é feita aqui no servidor, que lê a área protegida (restrito/empresas):
    // assim o CNPJ das empresas nunca vai para o celular do caixa. Só volta o NOME da empresa.
    let donoCnpj = "";
    const dig = String(x.cnpj || "").replace(/\D/g, "");
    if (dig.length === 14) {
      const doc = await admin.firestore().doc("restrito/empresas").get().catch((e) => { console.error("restrito", e?.message); return null; });
      const emps = doc?.data()?.lista || {};
      donoCnpj = Object.entries(emps).find(([, v]) => String(v?.cnpj || "").replace(/\D/g, "") === dig)?.[0] || "";
    }
    return { ...x, empresa: lista.includes(x.empresa) ? x.empresa : "", donoCnpj: lista.includes(donoCnpj) ? donoCnpj : "", segundos: Math.round((Date.now() - t0) / 1000) };
  },
);

// ===== Aviso no celular: nota de empresa sem foto (Daiane, 03/12/2026: "nos mesmos horários": 14h e fechamento/18h) =====
// Mesma conta da tela (js/avisonotas.js): empresa que comprou nesse período, no mesmo dia da semana,
// em pelo menos 2 das últimas 4 semanas, e hoje ainda está sem foto e sem "Não comprou hoje".
const TARDE_DESDE = "12:00";
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const menosDias = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
function notasValidas(regs) {
  const canceladas = new Set(regs.filter((r) => r.tipo === "cancelado" && r.refId).map((r) => r.refId));
  return regs.filter((r) => r.tipo === "nota" && !canceladas.has(r.id));
}
async function faltamNoPeriodo(periodo) {
  const db = admin.firestore();
  const d = hojeSP();
  const semanas = [7, 14, 21, 28].map((n) => menosDias(d, n));
  const pegar = async (q) => (await q.get()).docs.map((x) => ({ id: x.id, ...x.data() }));
  const [hist, regs] = await Promise.all([
    pegar(db.collection("notas").where("data", ">=", semanas[3]).where("data", "<=", semanas[0])),
    pegar(db.collection("notas").where("data", "==", d)),
  ]);
  const tarde = periodo === "tarde";
  const noPeriodo = (n) => tarde ? (n.hora || "") >= TARDE_DESDE : (n.hora || "") < TARDE_DESDE;
  const dias = {};
  for (const n of notasValidas(hist).filter((n) => semanas.includes(n.data) && !n.lancadaDepois && noPeriodo(n))) (dias[n.empresa] ??= new Set()).add(n.data);
  const costumam = Object.keys(dias).filter((e) => dias[e].size >= 2).sort();
  const hojeNotas = notasValidas(regs), sem = regs.filter((r) => r.tipo === "semcompra" && r.periodo === periodo);
  return costumam.filter((e) => !hojeNotas.some((n) => n.empresa === e && (!tarde || (n.hora || "") >= TARDE_DESDE)) && !sem.some((s) => s.empresa === e));
}
// Quem recebe: quem cuida das notas (Daiane, líderes e caixa), com login ativo.
async function celularesDaEquipe() {
  const db = admin.firestore();
  const usuarios = (await db.collection("usuarios").get()).docs
    .filter((u) => { const x = u.data(); return x.ativo !== false && (["dona", "lider"].includes(x.papel) || ((x.setor === "Caixa" || x.nome === "Fabrícia") && x.papel !== "gestor")); })
    .map((u) => u.id);
  const cel = [];
  for (let i = 0; i < usuarios.length; i += 30) {
    const q = await db.collection("celulares").where("uid", "in", usuarios.slice(i, i + 30)).get();
    cel.push(...q.docs.map((x) => x.id));
  }
  return cel;
}
// Notificação com título e texto (o iPhone precisa disso; só "dados" o Safari pode não mostrar).
const SITE = "https://madalenaserp.github.io/madalenas-sistema/";
const mensagem = (title, body, url, tag, ttl) => ({
  data: { title, body, url, tag },
  webpush: { headers: { Urgency: "high", TTL: String(ttl) }, notification: { title, body, icon: SITE + "icone-192.png", tag }, fcmOptions: { link: SITE + url } },
});
async function avisar(periodo) {
  const faltam = await faltamNoPeriodo(periodo);
  if (!faltam.length) return console.log("avisoNotas", periodo, "nada faltando");
  const tokens = await celularesDaEquipe();
  if (!tokens.length) return console.log("avisoNotas", periodo, "faltam", faltam.length, "mas nenhum celular ativado");
  const lista = faltam.length <= 3 ? faltam.join(", ") : `${faltam.slice(0, 3).join(", ")} e mais ${faltam.length - 3}`;
  const r = await admin.messaging().sendEachForMulticast({
    tokens,
    ...mensagem(`📷 Nota sem foto: ${faltam.length} empresa(s)`, `${lista}. Tire a foto ou marque "Não comprou hoje".`, "notas.html", `notas-${periodo}`, 3600),
  });
  const ruins = r.responses.map((x, i) => (!x.success && /not-registered|invalid-registration|invalid-argument/.test(x.error?.code || "") ? tokens[i] : null)).filter(Boolean);
  await Promise.all(ruins.map((t) => admin.firestore().collection("celulares").doc(t).delete()));
  console.log("avisoNotas", periodo, { faltam: faltam.length, enviados: r.successCount, falhas: r.failureCount, removidos: ruins.length });
}
const AGENDA = { timeZone: "America/Sao_Paulo", region: "southamerica-east1", retryCount: 0 };
exports.avisoNotasManha = onSchedule({ ...AGENDA, schedule: "0 14 * * *" }, () => avisar("manha"));
exports.avisoNotasTarde = onSchedule({ ...AGENDA, schedule: "0 18 * * *" }, () => avisar("tarde"));

// Aviso de teste: manda para os celulares de quem pediu (botão na tela inicial).
exports.testarAviso = onCall({ region: "southamerica-east1", maxInstances: 2 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Entre no sistema primeiro.");
  const q = await admin.firestore().collection("celulares").where("uid", "==", req.auth.uid).get();
  const tokens = q.docs.map((x) => x.id);
  if (!tokens.length) return { celulares: 0, enviados: 0 };
  const r = await admin.messaging().sendEachForMulticast({ tokens, ...mensagem("🔔 Teste do aviso", "Se você está vendo isto, os avisos de nota sem foto vão chegar neste celular.", "turno.html", "teste", 600) });
  console.log("testarAviso", { celulares: tokens.length, enviados: r.successCount, erros: r.responses.filter((x) => !x.success).map((x) => x.error?.code) });
  return { celulares: tokens.length, enviados: r.successCount };
});

// ===== Produção do dia sem registro (Daiane, 07/12/2026: "até as 15h"; o Daniel tem esquecido) =====
// 15h: avisa quem é da produção. 16h: se continuar sem, avisa a Daiane.
async function temProducaoHoje() {
  const regs = (await admin.firestore().collection("producao").where("data", "==", hojeSP()).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
  const canc = new Set(regs.filter((r) => r.tipo === "cancelamento").map((r) => r.refId));
  return regs.some((r) => r.tipo === "producao" && !canc.has(r.id));
}
async function celularesDe(filtro) {
  const db = admin.firestore();
  const uids = (await db.collection("usuarios").get()).docs.filter((u) => { const x = u.data(); return x.ativo !== false && filtro(x); }).map((u) => u.id);
  const cel = [];
  for (let i = 0; i < uids.length; i += 30) cel.push(...(await db.collection("celulares").where("uid", "in", uids.slice(i, i + 30)).get()).docs.map((x) => x.id));
  return cel;
}
async function avisarProducao(paraDona) {
  if (await temProducaoHoje()) return console.log("avisoProducao", paraDona ? "dona" : "producao", "já registrada");
  const tokens = await celularesDe((x) => paraDona ? x.papel === "dona" : ["Produção", "Confeitaria"].includes(x.setor) && x.papel !== "gestor");
  if (!tokens.length) return console.log("avisoProducao", paraDona ? "dona" : "producao", "sem celular ativado");
  const r = await admin.messaging().sendEachForMulticast({ tokens, ...(paraDona
    ? mensagem("⚠ Produção sem registro", "Já passou das 16h e a produção de hoje não foi lançada no sistema.", "producao-dia.html", "producao-dona", 3600)
    : mensagem("🍞 Lançar a produção de hoje", "Já são 15h e a produção do dia ainda não foi registrada. Lance agora em Produção do dia.", "producao-dia.html", "producao", 3600)) });
  console.log("avisoProducao", paraDona ? "dona" : "producao", { enviados: r.successCount, falhas: r.failureCount });
}
exports.avisoProducao = onSchedule({ ...AGENDA, schedule: "0 15 * * *" }, () => avisarProducao(false));
exports.avisoProducaoDona = onSchedule({ ...AGENDA, schedule: "0 16 * * *" }, () => avisarProducao(true));
