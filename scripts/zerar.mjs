// Apaga o TESTE DE UM DIA no Firestore (ação manual "Zerar teste de um dia"). Usa a conta de serviço.
// Regras da Daiane (05/12/2026): só um dia por vez, sempre com cópia na lixeira, registro de quem rodou,
// e nunca mexe em logins, folha, cobranças, cadastros nem históricos.
// DIA: AAAA-MM-DD   CONFIRMAR: APAGAR (apaga) ou CONTAR (só mostra quanto sairia, sem apagar nada)
// O log do GitHub é público: aqui só se imprime nome de coleção e quantidade, nunca dados.
import admin from "firebase-admin";
admin.initializeApp({ projectId: "madalenas-sistema" });
const db = admin.firestore();

// Só registros cujo campo "data" é o dia do teste. Assim um registro de verdade feito nesse dia sobre OUTRO dia
// (ex.: nota antiga lançada depois, anulação ou conferência de nota antiga) não é apagado.
const PELA_DATA = ["presenca", "livro", "consumo", "notas", "notas_fotos", "perdas", "perdas_fotos",
  "producao", "cozinha", "cozinha_fotos", "caixa", "caixa_fotos", "checklists", "checklists_fotos", "estoque", "estoque_fotos",
  "tarefas", "tarefas_fotos"];
// Encomendas não têm "data": vale o dia em que foram criadas (criadoEm, horário de Brasília).
const PELA_CRIACAO = ["encomendas"];
// Fora de propósito (não entram nunca): usuarios, config, restrito, folha, cobrancas, salarios, diarias, escala, fichas,
// estoque_cadastro, clientes e qualquer coleção *_historico.

const dia = String(process.env.DIA || "");
const acao = process.env.CONFIRMAR;
if (acao !== "APAGAR" && acao !== "CONTAR") throw new Error("Confirmação errada (use APAGAR ou CONTAR): nada foi apagado.");
if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dia) || isNaN(new Date(dia + "T12:00:00Z"))) throw new Error("Dia inválido: nada foi apagado.");
const soContar = acao === "CONTAR";
const quem = String(process.env.QUEM || "?"), execucao = String(process.env.EXECUCAO || "");
const em = new Date().toISOString();
// Dia em Brasília (UTC-3, sem horário de verão) convertido para o horário UTC em que criadoEm é gravado.
const inicioUTC = new Date(dia + "T03:00:00Z").toISOString(), fimUTC = new Date(new Date(dia + "T03:00:00Z").getTime() + 86400000).toISOString();

const registro = soContar ? null : await db.collection("zerar_registro").add({ dia, quem, execucao, em, situacao: "iniciado" });

let total = 0, pulados = 0;
const porColecao = {};
for (const c of [...PELA_DATA, ...PELA_CRIACAO]) {
  const q = PELA_CRIACAO.includes(c)
    ? db.collection(c).where("criadoEm", ">=", inicioUTC).where("criadoEm", "<", fimUTC)
    : db.collection(c).where("data", "==", dia);
  const docs = (await q.get()).docs;
  if (soContar) { if (docs.length) { console.log(`${c}: ${docs.length} sairia(m)`); porColecao[c] = docs.length; } total += docs.length; continue; }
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
    catch { // lote grande demais (ex.: fotos): tenta um por um e pula o que não couber na lixeira (esse NÃO é apagado)
      for (const d of parte) {
        try { const lote = db.batch(); copiarEApagar(lote, d); await lote.commit(); n++; } catch { pulados++; }
      }
    }
  }
  if (n) { console.log(`${c}: ${n} na lixeira`); porColecao[c] = n; }
  total += n;
}
if (soContar) console.log(`Só contagem: ${total} registro(s) do dia ${dia} sairiam. Nada foi apagado.`);
else {
  await registro.update({ situacao: "concluido", total, pulados, porColecao, fim: new Date().toISOString() });
  console.log(`Total: ${total} registro(s) do dia ${dia} foram para a lixeira.${pulados ? ` ${pulados} não couberam na lixeira e NÃO foram apagados.` : ""}`);
}
