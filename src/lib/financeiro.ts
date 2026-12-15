import { centavos, somaItens } from "./calc";
import type { FormaPagamento, Lancamento, OrdemServico, Venda } from "./schemas";

export type Conta = "empresa" | "pessoal";
export type Pagamento = {
  id: string;
  valor: number;
  data: string;
  formaPagamento: FormaPagamento;
  usuarioNome: string;
};
export function pago(l: Pick<Lancamento, "valor" | "pagoEm" | "valorPago">) {
  return centavos(l.valorPago ?? (l.pagoEm ? l.valor : 0));
}
export const restante = (l: Pick<Lancamento, "valor" | "pagoEm" | "valorPago">) =>
  centavos(Math.max(0, l.valor - pago(l)));
export function statusFinanceiro(l: Lancamento, hoje: string) {
  if (restante(l) === 0) return "Pago";
  if (l.vencimento < hoje) return "Vencido";
  return pago(l) > 0 ? "Parcial" : "Em aberto";
}
export function pagamentosDe(l: Lancamento): Pagamento[] {
  const historico = l.pagamentos ?? [];
  const registrado = centavos(historico.reduce((s, p) => s + p.valor, 0));
  const legado = centavos(pago(l) - registrado);
  return [
    ...(legado > 0 && (l.pagoEm || l.dataUltimoPagamento || l.vencimento)
      ? [
          {
            id: `legado-${l.id}`,
            valor: legado,
            data:
              l.origem === "pdv"
                ? l.vencimento || l.pagoEm || ""
                : l.pagoEm || l.dataUltimoPagamento || l.vencimento || "",
            formaPagamento: l.formaPagamento,
            usuarioNome: l.baixadoPor,
          },
        ]
      : []),
    ...historico,
  ];
}
export function adicionarPagamento(l: Lancamento, pagamento: Pagamento): Lancamento {
  if (
    !Number.isFinite(pagamento.valor) ||
    centavos(pagamento.valor) <= 0 ||
    centavos(pagamento.valor) > restante(l)
  )
    throw new Error("O pagamento deve ser positivo e não pode superar o saldo.");
  const valorPago = centavos(pago(l) + pagamento.valor);
  return {
    ...l,
    valorPago,
    pagamentos: [...(l.pagamentos ?? []), { ...pagamento, valor: centavos(pagamento.valor) }],
    dataUltimoPagamento: pagamento.data,
    pagoEm: valorPago === l.valor ? pagamento.data : "",
    baixadoPor: pagamento.usuarioNome,
  };
}
/**converte datas ISO (com fuso) para o dia local "AAAA-MM-DD"; datas simples ficam como estão. */
export function diaLocal(s: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const hojeLocal = () => diaLocal(new Date().toISOString());
export const dentroPeriodo = (data: string, de: string, ate: string) =>
  (!de || !ate || de <= ate) &&
  Boolean(data) &&
  (!de || diaLocal(data) >= de) &&
  (!ate || diaLocal(data) <= ate);
export function movimentacao(lancamentos: Lancamento[], de: string, ate: string) {
  return lancamentos.flatMap((l) =>
    pagamentosDe(l)
      .filter((p) => dentroPeriodo(p.data, de, ate))
      .map((p) => ({ ...p, lancamento: l })),
  );
}
export type ResumoVendas = {
  qtd: number;
  bruto: number;
  pecas: number;
  servicos: number;
  custo: number;
  liquido: number;
  formas: Record<string, number>;
};

/** OS e vendas do PDV pelo que foi efetivamente pago no período (proporcional em pagamento parcial). */
export function resumoVendas(
  lancamentos: Lancamento[],
  ordens: OrdemServico[],
  vendas: Venda[],
  de: string,
  ate: string,
): ResumoVendas {
  const porOS = new Map(ordens.map((o) => [o.id, o]));
  const porVenda = new Map(vendas.map((v) => [v.id, v]));
  const recebidos = lancamentos.filter(
    (l) => l.tipo === "receber" && (l.origem === "os" || l.origem === "pdv"),
  );
  const vistos = new Set<string>();
  let bruto = 0;
  let pecas = 0;
  let servicos = 0;
  let custo = 0;
  const formas: Record<string, number> = {};
  for (const { lancamento: l, valor, formaPagamento } of movimentacao(recebidos, de, ate)) {
    vistos.add(l.id);
    bruto += valor;
    formas[formaPagamento] = (formas[formaPagamento] ?? 0) + valor;
    const fracao = l.valor > 0 ? valor / l.valor : 0;
    if (l.origem === "os") {
      const o = porOS.get(l.referenciaId);
      if (!o) continue;
      const totPecas = somaItens(o.itens.filter((i) => i.tipo === "produto"));
      const totServ = somaItens(o.itens.filter((i) => i.tipo === "servico"));
      const sub = totPecas + totServ;
      const aposDesconto = sub > 0 ? (sub - o.descontoGeral) / sub : 1;
      pecas += totPecas * aposDesconto * fracao;
      servicos += totServ * aposDesconto * fracao;
      custo += o.itens.reduce((s, i) => s + i.quantidade * i.custoUnitario, 0) * fracao;
    } else {
      const v = porVenda.get(l.referenciaId);
      if (!v) continue;
      pecas += valor;
      custo += v.itens.reduce((s, i) => s + i.quantidade * i.custoUnitario, 0) * fracao;
    }
  }
  return {
    qtd: vistos.size,
    bruto: centavos(bruto),
    pecas: centavos(pecas),
    servicos: centavos(servicos),
    custo: centavos(custo),
    liquido: centavos(bruto - custo),
    formas: Object.fromEntries(Object.entries(formas).map(([f, v]) => [f, centavos(v)])),
  };
}
export type Atendimento = {
  id: string;
  origem: "os" | "pdv";
  numero: string;
  data: string;
  clienteId: string;
  clienteNome: string;
  veiculoId: string;
  total: number;
  situacao: "Pago" | "A receber" | "Não cobrado";
};

/** OS emitidas e vendas do balcão feitas no período (OS canceladas ficam de fora), da mais nova para a mais antiga. */
export function atendimentosDoPeriodo(
  ordens: OrdemServico[],
  vendas: Venda[],
  lancamentos: Lancamento[],
  de: string,
  ate: string,
): Atendimento[] {
  const deOS = ordens
    .filter((o) => o.tipo === "os" && o.status !== "Cancelada" && dentroPeriodo(o.emissao, de, ate))
    .map((o): Atendimento => {
      const total = centavos(somaItens(o.itens) - o.descontoGeral);
      return {
        id: o.id,
        origem: "os",
        numero: o.numero,
        data: o.emissao,
        clienteId: o.clienteId,
        clienteNome: "",
        veiculoId: o.veiculoId,
        total,
        situacao: !o.pago || o.formaPagamento === "A receber"
          ? "A receber"
          : o.formaPagamento === "Não cobrado" || total <= 0
            ? "Não cobrado"
            : "Pago",
      };
    });
  const dataLancamentoPorVenda = new Map<string, string>();
  for (const l of lancamentos) {
    if (l.origem === "pdv" && l.referenciaId && l.vencimento) {
      dataLancamentoPorVenda.set(l.referenciaId, l.vencimento);
    }
  }
  const deBalcao = vendas
    .filter((v) => {
      const dataEfetiva = dataLancamentoPorVenda.get(v.id) || v.data;
      return dentroPeriodo(dataEfetiva, de, ate);
    })
    .map((v): Atendimento => {
      const dataEfetiva = dataLancamentoPorVenda.get(v.id) || v.data;
      const emAberto = lancamentos.some(
        (l) => l.origem === "pdv" && l.referenciaId === v.id && restante(l) > 0,
      );
      return {
        id: v.id,
        origem: "pdv",
        numero: v.numero,
        data: dataEfetiva,
        clienteId: v.clienteId,
        clienteNome: v.clienteNome,
        veiculoId: "",
        total: v.total,
        situacao: emAberto ? "A receber" : "Pago",
      };
    });
  return [...deOS, ...deBalcao].sort((a, b) => b.data.localeCompare(a.data));
}
export function intervaloMes(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  if (!ano || !m) return { de: "", ate: "" };
  const ultimo = new Date(ano, m, 0).getDate();
  return { de: `${mes}-01`, ate: `${mes}-${ultimo}` };
}
export function exportarCSV(nome: string, cab: string[], linhas: unknown[][]) {
  const celula = (x: unknown) => {
    let s = String(x ?? "");
    if (/^[=+@\-\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const csv = "\uFEFF" + [cab, ...linhas].map((row) => row.map(celula).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}
