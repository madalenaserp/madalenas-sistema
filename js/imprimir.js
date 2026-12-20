// Impressão dos cupons. No iPhone/iPad o Safari às vezes não abre a janela de imprimir dentro das telas
// (Daiane, 20/12/2026: "não tá funcionando nem no Safari"): lá os cupons abrem numa página só deles (impressao.html),
// com botão Imprimir e a dica de Compartilhar → Imprimir.
export const ehIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
// Folha A4 (lista de controle para deixar na loja; Daiane, 20/12/2026): sempre na página própria, em qualquer aparelho.
export function imprimirA4(html) {
  try { localStorage.setItem("madalenas.impressao", html); } catch { return alert("Não consegui preparar a folha."); }
  location.href = "impressao.html?a4=1";
}
// paginaNoIphone: só a Daiane (a impressão de cupom das meninas na loja não muda; Daiane, 20/12/2026).
export function imprimirCupons(html, { paginaNoIphone = false, alvo = document.getElementById("impressao") } = {}) {
  if (ehIOS && paginaNoIphone) {
    try { localStorage.setItem("madalenas.impressao", html); location.href = "impressao.html"; return; } catch {}
  }
  alvo.innerHTML = html;
  window.print();
}
