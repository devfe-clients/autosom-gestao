import JsBarcode from "jsbarcode";
import { brl, dataHoraBR } from "@/lib/calc";
import type { Movimento, Produto } from "@/lib/schemas";

const EMPRESA = {
  nome: "ADRIANO AUTO SOM",
  detalhe: "Dayane Cristina Barbosa Santana · CNPJ 41.899.218/0001-07 · Praia Grande/SP",
};

// Tamanho da etiqueta (ajuste conforme a bobina/etiqueta que a Dayane usar)
export const ETIQUETA = { largura: "50mm", altura: "30mm" };

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c] ?? c);
const dataBR = (d: Date) => d.toLocaleDateString("pt-BR");

const CSS_RESET = "*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#000}";
const CSS_RELATORIO = `
@page{size:A4;margin:10mm}
body{font-size:10px}
.cab{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:10px}
.emp{font-size:18px;font-weight:bold;letter-spacing:2px}
.det{font-size:9px;color:#444;margin-top:2px}
.tit{text-align:right;font-size:10px;line-height:1.4}
.tit strong{font-size:14px}
table{width:100%;border-collapse:collapse}
thead{display:table-header-group}
th{background:#eee;-webkit-print-color-adjust:exact;print-color-adjust:exact;text-align:left;font-size:9px;text-transform:uppercase;padding:4px 5px;border:1px solid #bbb}
td{padding:3px 5px;border:1px solid #ccc;vertical-align:top}
tr{page-break-inside:avoid}
.d{text-align:right;white-space:nowrap}
.sub{font-size:9px;color:#555}
.resumo{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;page-break-inside:avoid}
.resumo > div{border:1px solid #999;padding:5px 9px;min-width:120px}
.resumo span{display:block;font-size:9px;color:#555;text-transform:uppercase}
.resumo b{font-size:13px}
`;

/** Imprime um HTML em iframe oculto (sem popup e sem mexer no CSS global do app). */
function imprimirHTML(titulo: string, css: string, corpo: string): boolean {
  document.querySelectorAll("iframe.iframe-impressao").forEach((el) => el.remove());
  const iframe = document.createElement("iframe");
  iframe.className = "iframe-impressao";
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;top:0;left:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none;z-index:-9999";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    return false;
  }
  doc.open();
  doc.write(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${CSS_RESET}${css}</style></head><body>${corpo}</body></html>`,
  );
  doc.close();
  win.addEventListener("afterprint", () => iframe.remove());
  window.setTimeout(() => {
    win.focus();
    win.print();
  }, 50);
  return true;
}

function cabecalho(titulo: string, subtitulo: string) {
  return `<header class="cab">
    <div><div class="emp">${esc(EMPRESA.nome)}</div><div class="det">${esc(EMPRESA.detalhe)}</div></div>
    <div class="tit"><strong>${esc(titulo)}</strong><div>${esc(subtitulo)}</div><div>Emitido em ${esc(dataHoraBR(new Date().toISOString()))}</div></div>
  </header>`;
}

// ---------- Etiqueta ----------
function svgCodigo(codigo: string): string {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const opcoes = { width: 2, height: 50, displayValue: true, fontSize: 12, margin: 0 };
  try {
    JsBarcode(svg, codigo, { ...opcoes, format: /^\d{13}$/.test(codigo) ? "EAN13" : "CODE128" });
  } catch {
    JsBarcode(svg, codigo, { ...opcoes, format: "CODE128" });
  }
  if (!svg.getAttribute("viewBox")) {
    svg.setAttribute("viewBox", `0 0 ${svg.getAttribute("width")} ${svg.getAttribute("height")}`);
  }
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  return svg.outerHTML;
}

export function imprimirEtiquetas(itens: { produto: Pick<Produto, "nome" | "codigoBarras" | "precoVenda">; copias: number }[]): boolean {
  const validos = itens.filter((i) => i.produto.codigoBarras && i.copias > 0);
  if (!validos.length) return false;
  const corpo = validos
    .map(({ produto: p, copias }) => {
      const um = `<div class="et"><div class="et-nome">${esc(p.nome)}</div>${svgCodigo(p.codigoBarras!)}<div class="et-preco">${esc(brl(p.precoVenda))}</div></div>`;
      return um.repeat(copias);
    })
    .join("");
  const css = `
@page{size:${ETIQUETA.largura} ${ETIQUETA.altura};margin:0}
.et{width:${ETIQUETA.largura};height:${ETIQUETA.altura};padding:1.5mm 2mm;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;page-break-after:always}
.et:last-child{page-break-after:auto}
.et-nome{font-size:8pt;font-weight:bold;line-height:1.1;max-height:2.2em;overflow:hidden}
.et svg{width:100%;max-height:11mm}
.et-preco{font-size:13pt;font-weight:bold}
`;
  return imprimirHTML("Etiquetas de Produtos", css, corpo);
}

export function imprimirEtiqueta(p: Pick<Produto, "nome" | "codigoBarras" | "precoVenda">, copias = 1): boolean {
  return imprimirEtiquetas([{ produto: p, copias }]);
}

// ---------- Movimentações ----------
export type PeriodoId = "hoje" | "7dias" | "mes" | "intervalo";

export function intervaloPeriodo(
  periodo: PeriodoId,
  de: string,
  ate: string,
  agora = new Date(),
): { inicio: Date; fim: Date; rotulo: string } | null {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const fimDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  if (periodo === "hoje") return { inicio: hoje, fim: fimDoDia(hoje), rotulo: `Hoje (${dataBR(hoje)})` };
  if (periodo === "7dias") {
    const ini = new Date(hoje);
    ini.setDate(ini.getDate() - 6);
    return { inicio: ini, fim: fimDoDia(hoje), rotulo: `Últimos 7 dias (${dataBR(ini)} a ${dataBR(hoje)})` };
  }
  if (periodo === "mes") {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    const fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
    return { inicio: ini, fim: fimDoDia(fim), rotulo: `Mês atual (${dataBR(ini)} a ${dataBR(fim)})` };
  }
  if (!de || !ate) return null;
  const ini = new Date(`${de}T00:00:00`);
  const fim = new Date(`${ate}T00:00:00`);
  if (Number.isNaN(ini.getTime()) || Number.isNaN(fim.getTime()) || ini > fim) return null;
  return { inicio: ini, fim: fimDoDia(fim), rotulo: `Período de ${dataBR(ini)} a ${dataBR(fim)}` };
}

export function filtrarMovimentos(movs: Movimento[], inicio: Date, fim: Date): Movimento[] {
  return movs
    .filter((m) => {
      const t = new Date(m.criadoEm ?? "").getTime();
      return t >= inicio.getTime() && t <= fim.getTime();
    })
    .sort((a, b) => (b.criadoEm ?? "").localeCompare(a.criadoEm ?? ""));
}

/** Texto da coluna "Origem / Motivo": ajuste mostra o motivo digitado. */
export function origemMovimento(m: Movimento): { titulo: string; detalhe: string } {
  const obs = (m.observacao ?? "").trim();
  if (m.origem === "ajuste") {
    return { titulo: !obs || obs === "Ajuste manual" ? "Ajuste manual" : `Ajuste ("${obs}")`, detalhe: "" };
  }
  return { titulo: m.origem, detalhe: obs };
}

export function imprimirMovimentos(movs: Movimento[], rotuloPeriodo: string): boolean {
  const entradas = movs.filter((m) => m.delta > 0).reduce((s, m) => s + m.delta, 0);
  const saidas = movs.filter((m) => m.delta < 0).reduce((s, m) => s + Math.abs(m.delta), 0);
  const linhas = movs
    .map((m) => {
      const o = origemMovimento(m);
      return `<tr>
        <td>${esc(dataHoraBR(m.criadoEm))}</td>
        <td>${esc(m.produtoNome)}</td>
        <td>${esc(m.tipo)}</td>
        <td class="d">${m.delta > 0 ? "+" : ""}${m.delta}</td>
        <td class="d">${m.saldoAnterior} → ${m.saldoApos}</td>
        <td>${esc(o.titulo)}${o.detalhe ? `<div class="sub">${esc(o.detalhe)}</div>` : ""}</td>
        <td>${esc(m.criadoPorNome ?? "")}</td>
      </tr>`;
    })
    .join("");
  const corpo = `${cabecalho("Movimentações de estoque", rotuloPeriodo)}
    <table>
      <thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th class="d">Qtd</th><th class="d">Saldo</th><th>Origem / Motivo</th><th>Por</th></tr></thead>
      <tbody>${linhas}</tbody>
    </table>
    <div class="resumo">
      <div><span>Movimentações</span><b>${movs.length}</b></div>
      <div><span>Entradas (un.)</span><b>+${entradas}</b></div>
      <div><span>Saídas (un.)</span><b>-${saidas}</b></div>
    </div>`;
  return imprimirHTML("Movimentações de estoque", CSS_RELATORIO, corpo);
}

// ---------- Inventário ----------
export function imprimirInventario(produtos: Produto[], verCusto: boolean): boolean {
  const lista = [...produtos].sort((a, b) => a.nome.localeCompare(b.nome));
  const tot = lista.reduce(
    (t, p) => ({ un: t.un + p.quantidade, custo: t.custo + p.quantidade * p.custo, venda: t.venda + p.quantidade * p.precoVenda }),
    { un: 0, custo: 0, venda: 0 },
  );
  const linhas = lista
    .map(
      (p) => `<tr>
        <td>${esc(p.nome)}${p.marca ? `<div class="sub">${esc(p.marca)}</div>` : ""}${p.localizacao ? `<div class="sub">Loc: ${esc(p.localizacao)}</div>` : ""}</td>
        <td>${esc(p.codigoBarras || "—")}</td>
        <td>${esc(p.categoria)}</td>
        <td class="d"><b>${p.quantidade}</b> ${esc(p.unidade)}</td>
        ${verCusto ? `<td class="d">${esc(brl(p.custo))}</td>` : ""}
        <td class="d">${esc(brl(p.precoVenda))}</td>
        ${verCusto ? `<td class="d">${esc(brl(p.quantidade * p.custo))}</td>` : ""}
        <td class="d">${esc(brl(p.quantidade * p.precoVenda))}</td>
      </tr>`,
    )
    .join("");
  const margem = tot.venda > 0 ? (((tot.venda - tot.custo) / tot.venda) * 100).toFixed(1) : "0.0";
  const corpo = `${cabecalho("Inventário de estoque", `${lista.length} produtos cadastrados`)}
    <table>
      <thead><tr>
        <th>Produto</th><th>Código</th><th>Categoria</th><th class="d">Saldo</th>
        ${verCusto ? '<th class="d">Custo un.</th>' : ""}<th class="d">Venda un.</th>
        ${verCusto ? '<th class="d">Total custo</th>' : ""}<th class="d">Total venda</th>
      </tr></thead>
      <tbody>${linhas}</tbody>
    </table>
    <div class="resumo">
      <div><span>Produtos</span><b>${lista.length}</b></div>
      <div><span>Unidades em estoque</span><b>${tot.un}</b></div>
      <div><span>Valor a preço de venda</span><b>${esc(brl(tot.venda))}</b></div>
      ${verCusto ? `<div><span>Valor a custo</span><b>${esc(brl(tot.custo))}</b></div><div><span>Lucro projetado</span><b>${esc(brl(tot.venda - tot.custo))} (${margem}%)</b></div>` : ""}
    </div>`;
  return imprimirHTML("Inventário de estoque", CSS_RELATORIO, corpo);
}