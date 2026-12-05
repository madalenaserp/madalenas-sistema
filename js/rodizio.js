// Rodízio de tarefas do balcão. Cada dia as tarefas são distribuídas entre quem trabalha no balcão
// (pula quem está de folga na escala) e no dia seguinte a distribuição gira uma posição.
// Para mudar a lista, mude só aqui. dias: só aparece nesses dias da semana (0=domingo, 1=segunda ... 6=sábado). fotos: "antes_depois" pede foto antes e depois; "uma" pede uma foto; null não pede foto.
import { EQUIPE } from "./equipe.js";
import { folgasNoDia } from "./escala.js";

export const TAREFAS_BALCAO = [
  { id: "balcao_prateleiras", texto: "Higienizar balcão e prateleiras", fotos: "antes_depois" },
  { id: "validade", texto: "Verificar validade de todos os produtos expostos", fotos: null },
  { id: "cafeteira", texto: "Limpar e higienizar a cafeteira", fotos: "antes_depois" },
  { id: "vitrine", texto: "Limpar a vitrine por dentro e por fora", fotos: "antes_depois" },
  { id: "geladeira", texto: "Limpar a geladeira de bebidas", fotos: "antes_depois" },
  { id: "descartaveis", texto: "Repor descartáveis e embalagens", fotos: null },
  { id: "estoque_bebidas", texto: "Organizar o estoque de bebidas e revenda", fotos: null },
  { id: "contar_estoque", texto: "Contar o estoque", fotos: null },
  { id: "mercadorias_expostas", texto: "Verificar mercadorias expostas (qualidade, identificação e preço)", fotos: null },
  { id: "maquininhas", texto: "Verificar se as maquininhas estão carregadas", fotos: "uma" },
  // Daiane, 16/11/2026: quem está na vez lança no sistema a produção que chega ao balcão (e confere as quantidades).
  { id: "conferir_producao", texto: "Lançar a produção: a cada fornada que chegar no balcão, contar e lançar em \"Produção do dia\" (avisar a líder se vier diferente do combinado)", fotos: "uma" },
  { id: "embalar", texto: "Embalar produtos (com etiqueta de validade e etiqueta da balança)", fotos: "uma" },
  // Limpezas da semana (Daiane, 08/11/2026): um dia fixo para cada.
  { id: "lixeiras", texto: "Lavar todas as lixeiras", fotos: "antes_depois", dias: [1] },
  { id: "varanda", texto: "Lavar a varanda", fotos: "antes_depois", dias: [3] },
  { id: "paredes_fora", texto: "Lavar as paredes de fora", fotos: "antes_depois", dias: [5] },
];
// Tarefas fixas de uma pessoa, todo dia que ela trabalha (fora do rodízio). Daiane, 10/11/2026.
export const TAREFAS_FIXAS = [
  // Daiane, 05/12/2026: o Lucas cuida da farinha de rosca.
  { id: "farinha_rosca", pessoa: "Lucas", texto: "Farinha de rosca: conferir se os pães que sobraram já estão no ponto, se as caixas estão limpas e organizadas e se já dá para fazer a farinha de rosca (se der, fazer)", fotos: "uma" },
  { id: "supervisao_embalagem", pessoa: "Maurina", texto: "Supervisionar a embalagem 1 a 2 horas depois que os produtos saem da produção: embalados, com etiqueta de validade e etiqueta da balança", fotos: "uma" },
];
const NOMES_DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const diasDaTarefa = (t) => (t.dias ? t.dias.map((d) => NOMES_DIAS[d]).join(" e ") : "");

// Quem entra no rodízio: balcão, lanches e a Fabrícia (Daiane, 10/11/2026).
// Na tela "Quem é da equipe" a Daiane marca quem entra no rodízio (campo rodizio); sem marcação, vale a regra acima.
// Supervisoras não entram no rodízio: a Maurina supervisiona e organiza a embalagem (Daiane, 16/11/2026).
export const SUPERVISORAS = ["Maurina"];
export const PESSOAS_BALCAO = EQUIPE.filter((p) => !SUPERVISORAS.includes(p.nome) && (p.rodizio ?? (["Balcão", "Lanches"].includes(p.setor) || p.nome === "Fabrícia"))).map((p) => p.nome);

const diasDesde = (dia) => { const [a, m, d] = dia.split("-").map(Number); return Math.round(Date.UTC(a, m - 1, d) / 86400000); };

// Devolve [{ tarefa, pessoa }] para o dia. Sem ninguém trabalhando, pessoa fica vazia.
export async function distribuir(dia) {
  const folgas = await folgasNoDia(dia);
  const trabalham = PESSOAS_BALCAO.filter((n) => !folgas.includes(n));
  const giro = diasDesde(dia);
  const [a, m, d] = dia.split("-").map(Number), semana = new Date(a, m - 1, d).getDay();
  // fora: quem não pega aquela tarefa (ex.: Maurina é supervisora e não confere a produção); passa para a próxima pessoa.
  const quem = (t, i) => { for (let k = 0; k < trabalham.length; k++) { const p = trabalham[(i + giro + k) % trabalham.length]; if (!t.fora?.includes(p)) return p; } return ""; };
  const rodizio = TAREFAS_BALCAO.filter((t) => !t.dias || t.dias.includes(semana)).map((t, i) => ({ tarefa: t, pessoa: quem(t, i) }));
  const fixas = TAREFAS_FIXAS.filter((t) => !folgas.includes(t.pessoa)).map((t) => ({ tarefa: t, pessoa: t.pessoa, fixa: true }));
  return [...fixas, ...rodizio];
}
