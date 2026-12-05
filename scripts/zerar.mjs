// Apaga o TESTE DE UM DIA no Firestore (ação manual "Zerar teste de um dia"). Usa a conta de serviço.
// Regras da Daiane (05/12/2026): só um dia por vez, sempre com cópia na lixeira, registro de quem rodou,
// e nunca mexe em logins, folha, cobranças, cadastros nem históricos.
// DIA: AAAA-MM-DD   CONFIRMAR: APAGAR
// O log do GitHub é público: aqui só se imprime nome de coleção e quantidade, nunca dados.
import admin from "firebase-admin";
admin.initializeApp({ projectId: "madalenas-sistema" });
const db = admin.firestore();

const COLECOES = ["presenca", "livro", "consumo", "notas", "notas_fotos", "perdas", "perdas_fotos",
  "producao", "cozinha", "cozinha_fotos", "caixa", "caixa_fotos", "checklists", "checklists_fotos", "estoque", "estoque_fotos",
  "tarefas", "tarefas_fotos", "encomendas"];
// Fora de propósito (não entram nunca): usuarios, config, restrito, folha, cobrancas, salarios, diarias, escala, fichas,
// estoque_cadastro, clientes e qualquer coleção *_historico.

const dia = String(process.env.DIA || "");
if (process.env.CONFIRMAR !== "APAGAR") throw new Error("Confirmação errada: nada foi apagado.");
if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dia) || isNaN(new Date(dia + "T12:00:00Z"))) throw new Error("Dia inválido: nada foi apagado.");
const quem = String(process.env.QUEM || "?"), execucao = String(process.env.EXECUCAO || "");
const em = new Date().toISOString();

let total = 0, pulados = 0;
const porColecao = {};
for (const c of COLECOES) {
  // Registros do dia (campo data) ou criados nesse dia (criadoEm, ex.: encomendas).
  const [a, b] = await Promise.all([
    db.collection(c).where("data", "==", dia).get(),
    db.collection(c).where("criadoEm", ">=", dia).where("criadoEm", "<", dia + "~").get(),
  ]);
  const docs = [...new Map([...a.docs, ...b.docs].map((d) => [d.ref.path, d])).values()];
  let n = 0;
  // Cada registro: cópia na lixeira + apagar, no MESMO lote (ou acontecem os dois, ou nenhum).
  const copiarEApagar = (lote, d) => {
    lote.set(db.collection("lixeira").doc(`${c}__${d.id}__${execucao}`), {
      ...d.data(), _colecao: c, _docId: d.id, _dia: dia, _apagadoEm: em, _apagadoPor: quem, _execucao: execucao,
    });
    lote.delete(d.ref);
  };
  for (let i = 0; i < docs.length; i += 200) {
    const parte = docs.slice(i, i + 200);
    try { const lote = db.batch(); parte.forEach((d) => copiarEApagar(lote, d)); await lote.commit(); n += parte.length; }
    catch { // um registro grande demais (ex.: foto) derruba o lote inteiro: tenta um por um e pula o que não couber na lixeira
      for (const d of parte) {
        try { const lote = db.batch(); copiarEApagar(lote, d); await lote.commit(); n++; } catch { pulados++; }
      }
    }
  }
  if (n) { console.log(`${c}: ${n} na lixeira`); porColecao[c] = n; }
  total += n;
}
await db.collection("zerar_registro").add({ dia, quem, execucao, em, total, pulados, porColecao });
console.log(`Total: ${total} registro(s) do dia ${dia} foram para a lixeira.${pulados ? ` ${pulados} não couberam na lixeira e NÃO foram apagados.` : ""}`);
