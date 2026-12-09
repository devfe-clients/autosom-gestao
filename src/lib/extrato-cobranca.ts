import { brl, dataBR, dataHoraBR } from "./calc";
import type { Cliente } from "./schemas";

export type Pendencia = {
  id: string;
  data: string;
  doc: string;
  origem: "Balcão" | "OS";
  veiculo: string;
  detalhe: string;
  valor: number;
};

const dia = (s: string) => dataBR(s.length === 10 ? `${s}T12:00:00` : s);

const MAPA: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => MAPA[c] ?? c);

export function mensagemCobranca(cliente: Cliente, itens: Pendencia[], total: number) {
  const linhas = itens
    .map((p) => `• ${dia(p.data)} · ${p.origem} ${p.doc}${p.veiculo ? ` · ${p.veiculo}` : ""} · ${brl(p.valor)}`)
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