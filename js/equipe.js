// Equipe e funções.
// papel: "dona" (tudo), "gestor" (só vê: painel e telas, sem lançar nada), "lider" (marca presença), "equipe".
// No sistema ligado ao Firebase, o papel que vale é o da coleção "usuarios" (as regras do servidor
// leem de lá). Esta lista serve para a tela de presença e para o modo teste.
// A lista da equipe fica no servidor, em config/equipe (RH → Quem é da equipe), protegida pelo login.
// Desde 05/12/2026 os nomes da equipe não ficam mais no código (o repositório é público): aqui só a gestão.
// Sem internet, vale a última lista que este aparelho conseguiu carregar depois do login.
import { ler } from "./db.js";

const PADRAO = [
  { nome: "Daiane", usuario: "daiane", setor: "Gestão", papel: "dona" },
  { nome: "Fábio", usuario: "fabio", setor: "Gestão", papel: "gestor" },
];

// Guarda a lista por 10 minutos (sessionStorage) para a troca de tela não esperar o servidor toda vez,
// e a última lista boa (localStorage) para quando a internet cair.
const CHAVE_EQ = "madalenas.equipe";
const CHAVE_ULTIMA = "madalenas.equipe.ultima";
// equipeIncompleta = a lista NÃO veio do servidor agora (sem internet ou antes do login): telas que gravam a lista
// inteira (escala, salários/diárias, quem é da equipe) não deixam salvar, para não tirar ninguém sem querer.
export let equipeIncompleta = false;
async function carregarEquipe() {
  const montar = (lista) => [...PADRAO, ...lista.filter((p) => p.nome && p.setor !== "Gestão")];
  const ultima = () => { try { const l = JSON.parse(localStorage.getItem(CHAVE_ULTIMA) || "null"); return Array.isArray(l) && l.length ? montar(l) : PADRAO; } catch { return PADRAO; } };
  try { const c = JSON.parse(sessionStorage.getItem(CHAVE_EQ) || "null"); if (c && Date.now() - c.em < 10 * 60 * 1000 && c.lista) return montar(c.lista); } catch {}
  try {
    const d = await ler("config", "equipe");
    try { sessionStorage.setItem(CHAVE_EQ, JSON.stringify({ em: Date.now(), lista: d?.lista?.length ? d.lista : null })); } catch {}
    if (d?.lista?.length) {
      try { localStorage.setItem(CHAVE_ULTIMA, JSON.stringify(d.lista.map((p) => ({ nome: p.nome, usuario: p.usuario, setor: p.setor, papel: p.papel, rodizio: p.rodizio })))); } catch {}
      return montar(d.lista);
    }
  } catch { /* antes do login ou sem internet: usa a última lista guardada neste aparelho */ }
  equipeIncompleta = true;
  return ultima();
}
export const esquecerEquipeGuardada = () => { try { sessionStorage.removeItem(CHAVE_EQ); } catch {} };
export const EQUIPE_PADRAO = PADRAO;
export const EQUIPE = await carregarEquipe();
export const SETORES = ["Caixa", "Balcão", "Lanches", "Produção", "Confeitaria"];

export const pessoa = (nome) => EQUIPE.find((p) => p.nome === nome);
export const EQUIPE_DO_TURNO = EQUIPE.filter((p) => p.setor !== "Gestão");

// O que cada função pode fazer.
export const LIVRO_EXTRA = ["Flávia"];
export const pode = {
  marcarPresenca: (u) => ["dona", "lider"].includes(u?.papel),
  verPainel: (u) => ["dona", "gestor"].includes(u?.papel),
  gerirEquipe: (u) => u?.papel === "dona",
  // O gestor (Fábio) só vê: não lança nem altera nada.
  somenteLeitura: (u) => u?.papel === "gestor",
  darOrdens: (u) => u?.papel === "dona",
  registrarNoLivro: (u) => ["dona", "lider"].includes(u?.papel),
  verLivroCompleto: (u) => ["dona", "gestor", "lider"].includes(u?.papel),
  // Livro: quem escreve ocorrências e passagem de turno além das líderes (Daiane, 05/12/2026: Flávia).
  escreverLivro: (u) => ["dona", "lider"].includes(u?.papel) || LIVRO_EXTRA.includes(u?.nome),
  lerLivroTodo: (u) => ["dona", "gestor", "lider"].includes(u?.papel) || LIVRO_EXTRA.includes(u?.nome),
  darVisto: (u) => u?.papel === "dona",
  // RH: só a Daiane (escala, logins e, depois, cadastro, uniformes, férias e vales).
  rh: (u) => u?.papel === "dona",
  montarEscala: (u) => u?.papel === "dona",
  // Consumo da equipe: quem está no caixa registra; líderes e gestão também.
  // Notas das empresas: caixa lança; líderes conferem; gestão acompanha.
  notasEmpresas: (u) => ["dona", "gestor", "lider"].includes(u?.papel) || u?.setor === "Caixa",
  editarNotas: (u) => ["dona", "lider"].includes(u?.papel) || u?.setor === "Caixa",
  // Produção: a equipe da produção e da confeitaria lança; a Daiane também; o Fábio só vê.
  producao: (u) => ["dona", "gestor"].includes(u?.papel) || ["Produção", "Confeitaria"].includes(u?.setor),
  // Toda a equipe vê a produção do dia (para conferir o que chegou no balcão); só a produção lança (Daiane, 16/11/2026).
  verProducao: (u) => !!u,
  // Desde 16/11/2026 toda a equipe lança a produção (Daiane); fica registrado quem lançou. O Fábio só vê.
  lancarProducao: (u) => !!u && u.papel !== "gestor",
  // Saídas do caixa: caixa, balconistas e líderes registram; Daiane e Fábio acompanham (o Fábio só vê).
  verCaixa: (u) => ["dona", "gestor", "lider"].includes(u?.papel) || ["Caixa", "Balcão"].includes(u?.setor),
  lancarCaixa: (u) => ["dona", "lider"].includes(u?.papel) || (u?.papel !== "gestor" && ["Caixa", "Balcão"].includes(u?.setor)),
  verConsumo: (u) => ["dona", "gestor", "lider"].includes(u?.papel) || u?.setor === "Caixa",
  registrarConsumo: (u) => ["dona", "lider"].includes(u?.papel) || u?.setor === "Caixa",
  // Clientes (CRM, 29/11/2026): toda a equipe cadastra no balcão; só a Daiane vê a lista e os relatórios e muda a etapa.
  // O Fábio vê a lista e os relatórios, sem mexer.
  cadastrarCliente: (u) => !!u && u.papel !== "gestor",
  verClientes: (u) => ["dona", "gestor"].includes(u?.papel),
  gerirClientes: (u) => u?.papel === "dona",
};
