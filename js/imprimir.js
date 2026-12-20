// Impressão no app instalado do iPhone (tela de início): o iOS às vezes não abre a janela de imprimir (Daiane, 20/12/2026).
// Mostra um aviso com o botão "Abrir no Safari", onde a impressão funciona.
export const iphoneApp = /iPhone|iPad|iPod/.test(navigator.userAgent) && (navigator.standalone === true || matchMedia("(display-mode: standalone)").matches);
export function avisoImpressao(depoisDe) {
  if (!iphoneApp || !depoisDe || document.getElementById("aviso-impr")) return;
  const d = document.createElement("div");
  d.id = "aviso-impr"; d.className = "aviso"; d.style.cssText = "font-size:14px;margin:6px 0";
  d.innerHTML = `Se a impressão não abriu: no app instalado do iPhone ela às vezes não funciona. <a href="x-safari-${location.href}">Abrir esta tela no Safari</a> e imprimir lá.`;
  depoisDe.after(d);
}
