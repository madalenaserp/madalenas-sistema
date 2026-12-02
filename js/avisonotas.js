// Aviso de nota de empresa sem foto no mesmo dia (Daiane, 02/12/2026: "2 avisos, da parte da manhã e da parte da tarde").
// Às 14h: empresas que costumam comprar de manhã e ainda estão sem nota hoje.
// No fechamento (a partir das 18h e no checklist de fechamento do caixa): empresas que costumam comprar à tarde.
// "Costuma comprar" = teve nota nesse período no mesmo dia da semana em pelo menos 2 das últimas 4 semanas.
// Quem está no caixa responde: tira a foto ou marca "Não comprou hoje" (registro novo; nada se apaga).
import { hoje } from "./sessao.js";
import { listar, listarEntre, acrescentar } from "./db.js";

export const HORA_MANHA = "14:00";
export const HORA_TARDE = "18:00";
const TARDE_DESDE = "12:00"; // nota fotografada a partir do meio-dia conta como compra da tarde
const PERIODO = { manha: "de manhã", tarde: "à tarde" };

const menosDias = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
const agora = () => new Date().toTimeString().slice(0, 5);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function notasValidas(regs) {
  const canceladas = new Set(regs.filter((r) => r.tipo === "cancelado" && r.refId).map((r) => r.refId));
  return regs.filter((r) => r.tipo === "nota" && !canceladas.has(r.id));
}

// Quem costuma comprar de manhã e de tarde nesse dia da semana (o histórico do dia é guardado na sessão).
async function costumam(d) {
  const chave = `madalenas.costumam.${d}`;
  try { const c = JSON.parse(sessionStorage.getItem(chave) || "null"); if (c) return c; } catch {}
  const semanas = [7, 14, 21, 28].map((n) => menosDias(d, n));
  const regs = await listarEntre("notas", "data", semanas[3], semanas[0]);
  const notas = notasValidas(regs).filter((n) => semanas.includes(n.data) && !n.lancadaDepois);
  const conta = (filtro) => {
    const dias = {};
    for (const n of notas.filter(filtro)) (dias[n.empresa] ??= new Set()).add(n.data);
    return Object.keys(dias).filter((e) => dias[e].size >= 2).sort();
  };
  const r = { manha: conta((n) => (n.hora || "") < TARDE_DESDE), tarde: conta((n) => (n.hora || "") >= TARDE_DESDE) };
  try { sessionStorage.setItem(chave, JSON.stringify(r)); } catch {}
  return r;
}

// Empresas que faltam no dia d. Devolve { manha: [...], tarde: [...], respondidas: [...] }.
// agoraHora: até que hora olhar (para o dia de hoje); dias anteriores mostram os dois períodos.
export async function faltamNotas(d = hoje(), { forcarTarde = false } = {}) {
  const [hab, regs] = await Promise.all([costumam(d), listar("notas", "data", d)]);
  const notas = notasValidas(regs);
  const sem = regs.filter((r) => r.tipo === "semcompra");
  const passou = d < hoje();
  const h = agora();
  const manha = passou || h >= HORA_MANHA
    ? hab.manha.filter((e) => !notas.some((n) => n.empresa === e) && !sem.some((s) => s.empresa === e && s.periodo === "manha")) : [];
  const tarde = passou || forcarTarde || h >= HORA_TARDE
    ? hab.tarde.filter((e) => !notas.some((n) => n.empresa === e && (n.hora || "") >= TARDE_DESDE) && !sem.some((s) => s.empresa === e && s.periodo === "tarde")) : [];
  return { manha, tarde, respondidas: sem };
}

export async function naoComprou(eu, empresa, periodo, d = hoje()) {
  return acrescentar("notas", { tipo: "semcompra", empresa, periodo, data: d, mes: d.slice(0, 7), hora: agora(),
    registradoPor: eu.nome, registradoPorUid: eu.uid, criadoEm: new Date().toISOString() });
}

// Desenha o aviso num elemento. podeResponder: caixa e líderes. onFoto(empresa, arquivo): na tela de notas, a foto abre ali mesmo.
export async function desenharAviso(el, eu, { podeResponder = false, onFoto = null, forcarTarde = false, aoResponder = null } = {}) {
  let f;
  try { f = await faltamNotas(hoje(), { forcarTarde }); } catch (e) { console.error(e); el.hidden = true; return; }
  const linhas = [...f.manha.map((e) => [e, "manha"]), ...f.tarde.map((e) => [e, "tarde"])];
  if (!linhas.length) { el.hidden = true; el.innerHTML = ""; return; }
  el.className = "cartao";
  el.style.borderLeft = "4px solid var(--alerta)";
  el.innerHTML = `<h2 style="margin:0 0 4px">📷 Nota de empresa sem foto</h2>
    <p class="suave" style="margin:0 0 8px">Estas empresas costumam comprar neste horário e ainda não têm foto da nota hoje. Tire a foto agora ou marque que não comprou.</p>
    <div style="display:flex;flex-direction:column;gap:8px">${linhas.map(([e, p], k) => `<div data-k="${k}" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;border-top:1px solid var(--linha);padding-top:8px">
      <span style="flex:1;min-width:140px"><b>${esc(e)}</b> <span class="suave">(compra ${PERIODO[p]})</span></span>
      ${podeResponder ? (onFoto ? `<label class="foto-btn" style="margin:0">📷 Foto da nota<input type="file" accept="image/*" capture="environment"></label>` : `<a class="botao principal" href="notas.html" style="padding:6px 10px;text-align:center">📷 Foto da nota</a>`)
        + `<button class="botao" data-nao style="padding:6px 10px;text-align:center">Não comprou hoje</button>` : ""}
    </div>`).join("")}</div>`;
  el.querySelectorAll("[data-k]").forEach((linha) => {
    const [e, p] = linhas[+linha.dataset.k];
    const inp = linha.querySelector("input[type=file]");
    if (inp) inp.onchange = (ev) => ev.target.files[0] && onFoto(e, ev.target.files[0]);
    const b = linha.querySelector("[data-nao]");
    if (b) b.onclick = async () => {
      if (!confirm(`Confirmar que a ${e} não comprou ${PERIODO[p]} hoje?`)) return;
      b.disabled = true;
      try { await naoComprou(eu, e, p); } catch { b.disabled = false; alert("Não consegui salvar. Verifique a internet e tente de novo."); return; }
      aoResponder?.(); desenharAviso(el, eu, { podeResponder, onFoto, forcarTarde, aoResponder });
    };
  });
  el.hidden = false;
}
