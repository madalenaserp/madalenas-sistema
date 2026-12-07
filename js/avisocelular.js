// Ativa o aviso no celular (notificação). Guarda o "endereço" do aparelho na coleção celulares; quem envia é o servidor.
const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const CHAVE_LOCAL = "madalenas.avisoCelular";

export const ehIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const instalado = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const suportado = "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;

export function jaAtivo() {
  try { return suportado && Notification.permission === "granted" && !!localStorage.getItem(CHAVE_LOCAL); } catch { return false; }
}

export async function ativar(eu) {
  if (!suportado) throw new Error(ehIphone && !instalado ? "instale" : "sem suporte");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("negado");
  const { firebase } = await import("./firebase.js");
  const fb = await firebase();
  const m = await import(`${SDK}/firebase-messaging.js`);
  if (!(await m.isSupported())) throw new Error("sem suporte");
  const reg = await navigator.serviceWorker.register("sw.js");
  await reg.update().catch(() => {});
  await navigator.serviceWorker.ready;
  const token = await m.getToken(m.getMessaging(fb.app), { serviceWorkerRegistration: reg });
  if (!token) throw new Error("sem token");
  await fb.fs.setDoc(fb.fs.doc(fb.db, "celulares", token), {
    token, uid: eu.uid, nome: eu.nome, aparelho: navigator.userAgent.slice(0, 160), em: new Date().toISOString(),
  });
  try { localStorage.setItem(CHAVE_LOCAL, new Date().toISOString()); } catch {}
  return token;
}

// Cartão na tela inicial: aparece até a pessoa ativar neste aparelho.
export function desenharCartao(el, eu) {
  if (jaAtivo()) {
    // Já ativado: um botão pequeno para testar se o aviso chega.
    el.className = ""; el.style.textAlign = "center";
    el.innerHTML = `<button type="button" class="botao" style="padding:6px 12px;font-size:14px">🔔 Mandar aviso de teste para este celular</button><p class="suave" id="ac-msg" style="margin:4px 0 0"></p>`;
    const b = el.querySelector("button");
    b.onclick = async () => {
      b.disabled = true; const m = el.querySelector("#ac-msg"); m.textContent = "Mandando…";
      try {
        const { firebase } = await import("./firebase.js"); const fb = await firebase();
        const resp = await fetch("https://southamerica-east1-madalenas-sistema.cloudfunctions.net/testarAviso", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await fb.conta.currentUser.getIdToken()}` }, body: JSON.stringify({ data: {} }) });
        const j = await resp.json(); if (!j.result) throw new Error(j.error?.message || resp.status);
        m.textContent = j.result.enviados ? "Mandei. Deve chegar em alguns segundos (bloqueie a tela para ver)." : "Este celular não está registrado. Toque em ativar de novo.";
        if (!j.result.enviados) { try { localStorage.removeItem(CHAVE_LOCAL); } catch {} setTimeout(() => desenharCartao(el, eu), 2500); }
      } catch (e) { m.textContent = `Não consegui mandar (${String(e?.message || e).slice(0, 80)}).`; }
      b.disabled = false;
    };
    el.hidden = false; return;
  }
  if (!suportado && !(ehIphone && !instalado)) { el.hidden = true; return; }
  el.className = "cartao";
  el.innerHTML = ehIphone && !instalado
    ? `<h2 style="margin:0 0 4px">🔔 Avisos no celular</h2><p class="suave" style="margin:0">No iPhone, o aviso só chega com o sistema instalado: no Safari, toque em <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>. Depois abra pelo ícone e ative aqui.</p>`
    : `<h2 style="margin:0 0 4px">🔔 Avisos no celular</h2><p class="suave" style="margin:0 0 8px">${["Produção", "Confeitaria"].includes(eu.setor) ? "Receba um aviso às 15h se a produção do dia ainda não foi registrada." : "Receba um aviso às 14h e às 18h quando tiver nota de empresa sem foto."}</p>
       <button class="botao principal" type="button" style="width:100%;text-align:center">Receber avisos neste celular</button><p class="suave" id="ac-msg" style="margin:6px 0 0"></p>`;
  const b = el.querySelector("button");
  if (b) b.onclick = async () => {
    b.disabled = true; el.querySelector("#ac-msg").textContent = "Ativando…";
    try { await ativar(eu); el.innerHTML = `<p style="margin:0">✅ Pronto! Este celular vai receber os avisos.</p>`; setTimeout(() => (el.hidden = true), 4000); }
    catch (e) {
      const msg = { negado: "O celular bloqueou os avisos. Libere nas configurações do navegador (Notificações) e tente de novo.", instale: "Instale o sistema na tela de início primeiro.", "sem suporte": "Este navegador não aceita avisos. Use o Chrome (Android) ou o app instalado (iPhone)." }[e.message];
      el.querySelector("#ac-msg").textContent = msg || `Não consegui ativar (${String(e?.message || e).slice(0, 120)}). Tente de novo.`;
      window.Sentry?.captureMessage(`Aviso no celular: falhou · ${String(e?.message || e).slice(0, 200)}`, "warning");
      b.disabled = false;
    }
  };
  el.hidden = false;
}
