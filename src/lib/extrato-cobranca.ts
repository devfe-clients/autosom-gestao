import { brl, centavos, dataBR, dataHoraBR } from "./calc";
import { restante } from "./financeiro";
import { totalOrdem } from "./relatorios";
import type { Cliente, Lancamento, OrdemServico, Veiculo, Venda } from "./schemas";

export type Pendencia = {
  id: string;
  data: string;
  doc: string;
  origem: "Balcão" | "OS";
  veiculo: string;
  detalhe: string;
  valor: number;
};

/** Quanto ainda falta receber de uma OS (0 se quitada, cancelada ou não cobrada). */
export function saldoOS(o: OrdemServico, lancamentos: Lancamento[]): number {
  if (o.tipo !== "os" || o.status === "Cancelada" || o.formaPagamento === "Não cobrado") return 0;
  if (o.pago && o.formaPagamento !== "A receber") return 0;
  const total = Math.max(0, totalOrdem(o));
  if (!o.pago) return total;
  const vinculados = lancamentos.filter((l) => l.origem === "os" && l.referenciaId === o.id);
  if (vinculados.length === 0) return total;
  return Math.max(0, centavos(vinculados.reduce((s, l) => s + restante(l), 0)));
}

/** Tudo o que o cliente deve: OSs entregues ou faturadas "A receber" e vendas do balcão. */
export function montarPendencias(
  clienteId: string,
  dados: { ordens: OrdemServico[]; vendas: Venda[]; veiculos: Veiculo[]; lancamentos: Lancamento[] },
): Pendencia[] {
  const { ordens, vendas, veiculos, lancamentos } = dados;
  const nomeVeiculo = (id: string) => {
    const v = veiculos.find((x) => x.id === id);
    return v ? `${[v.marca, v.modelo].filter(Boolean).join(" ")}${v.placa ? ` (${v.placa})` : ""}`.trim() : "";
  };
  const balcao: Pendencia[] = vendas
    .filter((v) => v.clienteId === clienteId && v.formaPagamento === "A receber")
    .flatMap((v) => {
      const l = lancamentos.find((x) => x.origem === "pdv" && x.referenciaId === v.id);
      const devido = centavos(l ? restante(l) : v.total);
      if (devido <= 0.004) return [];
      return [{ id: v.id, data: v.data, doc: v.numero, origem: "Balcão" as const, veiculo: "", detalhe: v.itens.map((i) => `${i.quantidade}x ${i.descricao}`).join(", "), valor: devido }];
    });
  const servicos: Pendencia[] = ordens
    .filter((o) => o.clienteId === clienteId && (o.status === "Entregue" || o.formaPagamento === "A receber"))
    .flatMap((o) => {
      const devido = saldoOS(o, lancamentos);
      if (devido <= 0.004) return [];
      return [{ id: o.id, data: o.emissao, doc: o.numero, origem: "OS" as const, veiculo: nomeVeiculo(o.veiculoId), detalhe: o.itens.map((i) => i.descricao).join(", "), valor: devido }];
    });
  return [...balcao, ...servicos].sort((a, b) => a.data.localeCompare(b.data));
}

export const totalPendencias = (itens: Pendencia[]) => centavos(itens.reduce((s, p) => s + p.valor, 0));

const dia = (s: string) => dataBR(s.length === 10 ? `${s}T12:00:00` : s);

const MAPA: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => MAPA[c] ?? c);

export function mensagemCobranca(cliente: Cliente, itens: Pendencia[], total: number) {
  const linhas = itens
    .map((p) => {
      const detalhe = p.detalhe.length > 120 ? `${p.detalhe.slice(0, 117)}...` : p.detalhe;
      return `• ${dia(p.data)} · ${p.origem} ${p.doc}${p.veiculo ? ` · ${p.veiculo}` : ""} · ${brl(p.valor)}${detalhe ? `\n   ${detalhe}` : ""}`;
    })
    .join("\n");
  return `Olá ${cliente.nome}! Aqui é da Adriano Auto Som. Identificamos valores em aberto no seu cadastro:\n\n${linhas}\n\nTotal em aberto: ${brl(total)}.\n\nPodemos combinar o pagamento? Obrigado!`;
}

/** Abre uma janela só com o extrato e chama a impressão. Retorna false se o navegador bloqueou o pop-up. */
export function imprimirExtratoCobranca(cliente: Cliente, itens: Pendencia[], total: number): boolean {
  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) return false;
  const linhas = itens
    .map(
      (p) =>
        `<tr><td>${esc(dia(p.data))}</td><td>${esc(p.doc)}</td><td>${p.origem}</td><td>${esc(p.veiculo || "—")}</td><td>${esc(p.detalhe)}</td><td class="v">${esc(brl(p.valor))}</td></tr>`,
    )
    .join("");
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Extrato de cobrança - ${esc(cliente.nome)}</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:32px;font-size:13px}
  h1{font-size:20px;margin:0}h2{font-size:15px;margin:18px 0 6px}
  .topo{display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:14px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;vertical-align:top}
  th{background:#eee}td.v{text-align:right;white-space:nowrap}
  .total{margin-top:14px;text-align:right;font-size:16px;font-weight:bold}
  .rodape{margin-top:28px;font-size:11px;color:#555}
</style></head><body>
<div class="topo"><div><h1>Adriano Auto Som</h1><div>Extrato de cobrança</div></div><div>Emitido em ${esc(dataHoraBR(new Date().toISOString()))}</div></div>
<div><strong>Cliente:</strong> ${esc(cliente.nome)}<br><strong>Telefone:</strong> ${esc(cliente.telefone || "—")}</div>
<h2>Valores em aberto</h2>
<table><thead><tr><th>Data</th><th>Nº</th><th>Origem</th><th>Veículo</th><th>Itens</th><th>Valor</th></tr></thead><tbody>${linhas}</tbody></table>
<div class="total">Total em aberto: ${esc(brl(total))}</div>
<div class="rodape">Em caso de dúvidas, entre em contato com a Adriano Auto Som.</div>
</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}