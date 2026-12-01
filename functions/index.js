// Leitura das notas das empresas (Comprovante de VENDA do Guappo) com o Claude, no servidor.
// A chave fica no Secret Manager (ANTHROPIC_API_KEY); o celular nunca vê a chave.
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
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
    return { ...x, empresa: lista.includes(x.empresa) ? x.empresa : "", segundos: Math.round((Date.now() - t0) / 1000) };
  },
);
