// Impressão dos cupons. No iPhone/iPad o Safari às vezes não abre a janela de imprimir dentro das telas
// (Daiane, 20/12/2026: "não tá funcionando nem no Safari"): lá os cupons abrem numa página só deles (impressao.html),
// com botão Imprimir e a dica de Compartilhar → Imprimir.
export const ehIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export function imprimirCupons(html, alvo = document.getElementById("impressao")) {
  if (ehIOS) {
    try { localStorage.setItem("madalenas.impressao", html); location.href = "impressao.html"; return; } catch {}
  }
  alvo.innerHTML = html;
  window.print();
}
