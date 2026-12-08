// Equipe e funções.
// papel: "dona" (tudo), "gestor" (só vê: painel e telas; a única gravação é registrar compras no estoque), "lider" (marca presença), "equipe".
// No sistema ligado ao Firebase, o papel que vale é o da coleção "usuarios" (as regras do servidor
// leem de lá). Esta lista serve para a tela de presença e para o modo teste.
// Desde 10/11/2026 a Daiane troca as pessoas em RH → Quem é da equipe (fica no servidor, em config/equipe);
// esta lista abaixo só vale enquanto ela não salvar a dela (ou sem internet / antes do login).
import { ler } from "./db.js";

const PADRAO = [
  { nome: "Daiane", usuario: "daiane", setor: "Gestão", papel: "dona" },
  { nome: "Fábio", usuario: "fabio", setor: "Gestão", papel: "gestor" },
  { nome: "Dara", usuario: "dara", setor: "Caixa", papel: "lider" },
  { nome: "Fabrícia", usuario: "fabricia", setor: "Balcão", papel: "equipe" },
  { nome: "Jéssica", usuario: "jessica", setor: "Balcão", papel: "lider" },
  { nome: "Natália", usuario: "natalia", setor: "Balcão", papel: "equipe" },
  { nome: "Flávia", usuario: "flavia", setor: "Balcão", papel: "equipe" },
  { nome: "Lucas", usuario: "lucas", setor: "Balcão", papel: "equipe" },
  { nome: "Maurina", usuario: "maurina", setor: "Balcão", papel: "equipe" },
  { nome: "Ana Clésia", usuario: "anaclesia", setor: "Lanches", papel: "equipe" },
  { nome: "Maria Helena", usuario: "mariahelena", setor: "Lanches", papel: "equipe" },
  { nome: "Daniel", usuario: "daniel", setor: "Produção", papel: "equipe" },
  { nome: "Pablo", usuario: "pablo", setor: "Produção", papel: "equipe" },
  { nome: "Rinaldo", usuario: "rinaldo", setor: "Produção", papel: "equipe" },
  { nome: "Maxwell", usuario: "maxwell", setor: "Produção", papel: "equipe" },
  { nome: "Gabriel", usuario: "gabriel", setor: "Produção", papel: "equipe" },
  { nome: "Eduardo", usuario: "eduardo", setor: "Confeitaria", papel: "equipe" },
];

// Guarda a lista por 10 minutos neste aparelho para a troca de tela não esperar o servidor toda vez.
const CHAVE_EQ = "madalenas.equipe";
async function carregarEquipe() {
  const montar = (lista) => [...PADRAO.filter((p) => p.setor === "Gestão"), ...lista.filter((p) => p.nome && p.setor !== "Gestão")];
  try { const c = JSON.parse(sessionStorage.getItem(CHAVE_EQ) || "null"); if (c && Date.now() - c.em < 10 * 60 * 1000) return c.lista ? montar(c.lista) : PADRAO; } catch {}
  try {
    const d = await ler("config", "equipe");
    try { sessionStorage.setItem(CHAVE_EQ, JSON.stringify({ em: Date.now(), lista: d?.lista?.length ? d.lista : null })); } catch {}
    if (d?.lista?.length) return montar(d.lista);
  } catch { /* antes do login ou sem internet: usa a lista padrão (e não guarda) */ }
  return PADRAO;
}
export const esquecerEquipeGuardada = () => { try { sessionStorage.removeItem(CHAVE_EQ); } catch {} };
export const EQUIPE_PADRAO = PADRAO;
export const EQUIPE = await carregarEquipe();
export const SETORES = ["Caixa", "Balcão", "Lanches", "Produção", "Confeitaria"];

export const pessoa = (nome) => EQUIPE.find((p) => p.nome === nome);
export const EQUIPE_DO_TURNO = EQUIPE.filter((p) => p.setor !== "Gestão");

// O que cada função pode fazer.
export const LIVRO_EXTRA = ["Flávia"];
// Notas das empresas além do caixa e das líderes (Daiane, 08/12/2026: Fabrícia fica com as telas do balcão e continua com as notas da manhã).
export const NOTAS_EXTRA = ["Fabrícia"];
export const pode = {
  marcarPresenca: (u) => ["dona", "lider"].includes(u?.papel),
  verPainel: (u) => ["dona", "gestor"].includes(u?.papel),
  gerirEquipe: (u) => u?.papel === "dona",
  // O gestor (Fábio) só vê: não lança nem altera nada (exceção: compras no estoque, tratada em estoque.html e nas regras).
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
  notasEmpresas: (u) => ["dona", "gestor", "lider"].includes(u?.papel) || u?.setor === "Caixa" || NOTAS_EXTRA.includes(u?.nome),
  editarNotas: (u) => ["dona", "lider"].includes(u?.papel) || u?.setor === "Caixa" || (u?.papel !== "gestor" && NOTAS_EXTRA.includes(u?.nome)),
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
