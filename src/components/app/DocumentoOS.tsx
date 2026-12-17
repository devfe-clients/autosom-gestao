import type { ReactNode } from "react";
import { brl, centavos, dataHoraBR, totalItem } from "@/lib/calc";
import { useEmpresa } from "@/lib/empresa";
import { itensChecklist, type Checklist, type Cliente, type OrdemServico, type Veiculo } from "@/lib/schemas";
import { BadgeAtendimento } from "./BadgeAtendimento";

// A4 com margem de 10 mm e cores/fundos preservados na impressão (só vale enquanto a tela de OS está aberta)
const CSS_IMPRESSAO = `
@page { size: A4; margin: 10mm; }
@media print {
  .folha-a4, .folha-a4 * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

/** Datas "AAAA-MM-DD" (input date) são formatadas na mão para não voltar um dia por causa do fuso. */
function dataSimples(s: string): string {
  if (!s) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
}

/** Fotos do Cloudinary saem reduzidas (480 px); data: URLs ficam como estão. */
function miniatura(url: string): string {
  return url.startsWith("https://res.cloudinary.com/") ? url.replace("/upload/", "/upload/w_480,q_auto/") : url;
}

function Quadro({ titulo, children, permiteQuebra }: { titulo: string; children: ReactNode; permiteQuebra?: boolean | undefined }) {
  return (
    <section className={`mt-3 border border-neutral-400 ${permiteQuebra ? "" : "break-inside-avoid"}`}>
      <h3 className="border-b border-neutral-400 bg-neutral-200 px-2 py-1 text-[11px] font-bold uppercase tracking-wide">{titulo}</h3>
      <div className="p-2 text-xs leading-relaxed">{children}</div>
    </section>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <p>
      <span className="font-semibold">{rotulo}:</span> {valor || "—"}
    </p>
  );
}

function LinhaTotal({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex justify-between">
      <span>{rotulo}</span>
      <span>{valor}</span>
    </div>
  );
}

export function DocumentoOS({ o, cliente, veiculo, ck, total }: {
  o: OrdemServico;
  cliente: Cliente | undefined;
  veiculo: Veiculo | undefined;
  ck: Checklist;
  total: number;
}) {
  const EMPRESA = useEmpresa();
  const isOS = o.tipo === "os";
  const mostrarGarantiaGeral = !isOS || (!!o.garantia && o.garantia !== "Sem garantia");
  const validadeTexto = !o.validade
    ? `Este orçamento é válido por ${o.validadeDias} dias a partir da emissão.`
    : o.validade === "Enquanto durarem os estoques"
      ? "Este orçamento é válido enquanto durarem os estoques."
      : `Este orçamento é válido por ${o.validade} a partir da emissão.`;

  const agora = new Date();
  const totServicos = centavos(o.itens.filter((i) => i.tipo === "servico").reduce((s, i) => s + totalItem(i), 0));
  const totPecas = centavos(o.itens.filter((i) => i.tipo === "produto").reduce((s, i) => s + totalItem(i), 0));
  const inspecionados = itensChecklist.filter((item) => ck.itens[item]);
  const fotos = ck.fotos ?? [];
  const assinaturas = [
    { titulo: `${EMPRESA.nomeFantasia} (Empresa)`, nome: "" },
    { titulo: "Responsável técnico", nome: o.tecnico },
    { titulo: "Cliente", nome: cliente?.nome ?? "" },
  ];

  return (
    <div className="rounded-lg bg-muted p-3 sm:p-8 print:bg-transparent print:p-0">
      <style>{CSS_IMPRESSAO}</style>
      <article className="area-impressao folha-a4 mx-auto max-w-4xl rounded-sm bg-white p-4 text-black shadow-xl sm:p-8 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        {/* Cabeçalho */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-black pb-3">
          <div className="flex items-start gap-3">
            <img src="/SELO.png" alt={EMPRESA.nomeFantasia} className="h-20 w-20 shrink-0 object-contain" />
            <div className="text-xs leading-snug">
              <p className="text-lg font-extrabold tracking-widest">{EMPRESA.nomeFantasia.toUpperCase()}</p>
              <p>{EMPRESA.razaoSocial}</p>
              <p>CNPJ {EMPRESA.cnpj}</p>
              <p>{EMPRESA.endereco}</p>
              <p>{EMPRESA.cidade}</p>
              {EMPRESA.telefone && <p>Tel.: {EMPRESA.telefone}</p>}
            </div>
          </div>
          <div className="text-right text-xs leading-snug">
            <div className="flex items-center justify-end gap-2">
              <p className="text-xl font-extrabold tracking-wide">{isOS ? "ORDEM DE SERVIÇO" : "ORÇAMENTO"}</p>
              {isOS && <BadgeAtendimento tipo={o.tipoAtendimento} />}
            </div>
            <p className="text-sm font-bold">Nº {o.numero || "(não salva)"}</p>
            <p>Emissão: {dataSimples(o.emissao)}</p>
            <p>Previsão: {dataSimples(o.previsao)}</p>
            <p>
              {isOS ? "Status" : "Situação"}: {isOS ? o.status : o.situacaoOrcamento}
            </p>
            <p>Técnico: {o.tecnico || "—"}</p>
          </div>
        </header>

        {/* Cliente */}
        <Quadro titulo="Dados do cliente">
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
            <Dado rotulo="Nome" valor={cliente?.nome ?? ""} />
            <Dado rotulo="CPF/CNPJ" valor={cliente?.cpfCnpj ?? ""} />
            <Dado rotulo="Telefone/Contato" valor={cliente?.telefone ?? ""} />
            <Dado rotulo="Responsável técnico" valor={o.tecnico} />
          </div>
        </Quadro>

        {/* Veículo */}
        <Quadro titulo="Dados do veículo">
          <div className="grid grid-cols-3 gap-x-4 gap-y-0.5">
            <Dado rotulo="Marca/Modelo" valor={veiculo ? `${veiculo.marca} ${veiculo.modelo}`.trim() : ""} />
            <Dado rotulo="Placa" valor={veiculo?.placa ?? ""} />
            <Dado rotulo="Cor" valor={veiculo?.cor ?? ""} />
            <Dado rotulo="Ano" valor={veiculo?.ano ? String(veiculo.ano) : ""} />
            <Dado rotulo="KM" valor={isOS && ck.km ? `${ck.km.toLocaleString("pt-BR")} km` : ""} />
            <p>
              <span className="font-semibold">Chassi:</span>{" "}
              <span className="inline-block w-32 border-b border-neutral-500 align-bottom">&nbsp;</span>
            </p>
          </div>
        </Quadro>

        {(o.servicoSolicitado || o.observacoes) && (
          <Quadro titulo="Serviço solicitado e observações">
            {o.servicoSolicitado && (
              <div>
                <span className="font-semibold">Serviço solicitado:</span>
                <ul className="mt-1 list-disc pl-5 space-y-0.5 font-medium text-neutral-800">
                  {o.servicoSolicitado
                    .split("\n")
                    .map((l) => l.trim())
                    .filter(Boolean)
                    .map((item, idx) => (
                      <li key={idx}>{item.replace(/^[•\-\*]\s*/, "")}</li>
                    ))}
                </ul>
              </div>
            )}
            {o.observacoes && (
              <p className="mt-1 whitespace-pre-wrap">
                <span className="font-semibold">Observações:</span> {o.observacoes}
              </p>
            )}
          </Quadro>
        )}

        {isOS && (
          <Quadro titulo="Vistoria de entrada" permiteQuebra>
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3">
              <Dado rotulo="Hodômetro (KM)" valor={ck.km ? `${ck.km.toLocaleString("pt-BR")} km` : ""} />
              <Dado rotulo="Combustível" valor={ck.combustivel} />
              {ck.tensaoBateria && <Dado rotulo="Tensão da bateria" valor={ck.tensaoBateria} />}
            </div>
            <div className="mt-0.5">
              <Dado rotulo="Pertences" valor={ck.pertences ?? ""} />
            </div>
            {inspecionados.length > 0 && (
              <div className="mt-2 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {inspecionados.map((item) => (
                  <div key={item} className="flex justify-between border-b border-neutral-300 py-0.5">
                    <span>{item}</span>
                    <span className={ck.itens[item] === "Avariado" ? "font-bold" : ""}>{ck.itens[item]}</span>
                  </div>
                ))}
              </div>
            )}
            {fotos.length > 0 && (
              <div className="mt-2 grid grid-cols-3 gap-1 sm:grid-cols-4 md:grid-cols-5">
                {fotos.map((url) => (
                  <img key={url} src={miniatura(url)} alt="Foto da vistoria" loading="eager" referrerPolicy="no-referrer" className="h-24 w-full break-inside-avoid rounded-sm border border-neutral-300 object-cover" />
                ))}
              </div>
            )}
            {ck.responsavel && (
              <p className="mt-2 text-[10px] text-neutral-600">
                Conferido por {ck.responsavel} em {dataHoraBR(ck.dataHora)}
              </p>
            )}
          </Quadro>
        )}
        <Quadro titulo="Serviços e peças" permiteQuebra>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-400 text-left">
                <th className="py-1">Descrição</th>
                <th className="w-28 py-1 pr-2 text-left">Garantia</th>
                <th className="w-12 py-1 text-right">Qtd</th>
                <th className="w-24 py-1 text-right">Valor unit.</th>
                <th className="w-24 py-1 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {o.itens.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-2 text-center text-neutral-500">Nenhum item lançado.</td>
                </tr>
              ) : (
                o.itens.map((i) => (
                  <tr key={i.id} className="break-inside-avoid border-b border-neutral-200">
                    <td className="py-1 pr-2">
                      {i.descricao}
                      <span className="ml-1 text-[10px] text-neutral-500">
                        ({i.tipo === "produto" ? "peça" : "serviço"}
                        {i.tecnico ? ` · ${i.tecnico}` : ""})
                      </span>
                      {(i.desconto ?? 0) > 0 && (
                        <span className="block text-[10px] text-neutral-600">
                          Valor bruto {brl(centavos(i.quantidade * i.valorUnitario))} − desconto {brl(i.desconto ?? 0)}
                        </span>
                      )}
                    </td>
                    <td className="py-1 pr-2 text-left">{i.garantia || "—"}</td>
                    <td className="py-1 text-right">{i.quantidade}</td>
                    <td className="py-1 text-right">{brl(i.valorUnitario)}</td>
                    <td className="py-1 text-right">{brl(totalItem(i))}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <div className="ml-auto mt-3 w-64 break-inside-avoid space-y-0.5 text-xs">
            <LinhaTotal rotulo="Total serviços" valor={brl(totServicos)} />
            <LinhaTotal rotulo="Total peças" valor={brl(totPecas)} />
            {o.descontoGeral > 0 && <LinhaTotal rotulo="Desconto" valor={`− ${brl(o.descontoGeral)}`} />}
            <div className="flex justify-between border-t-2 border-black pt-1 text-sm font-extrabold">
              <span>{isOS ? "Total a pagar" : "Total do orçamento"}</span>
              <span>{brl(total)}</span>
            </div>
            {o.pago && (
              <p className="text-right font-bold">
                {o.formaPagamento === "A receber"
                  ? "A RECEBER"
                  : o.formaPagamento === "Não cobrado" || total <= 0
                    ? "NÃO COBRADO (GARANTIA / RETRABALHO)"
                    : "PAGO"}
              </p>
            )}
            {o.pago && o.pagamentos && o.pagamentos.length > 1 && (
              <p className="text-right text-[11px]">
                Pagamento dividido:{" "}
                {o.pagamentos
                  .map((p) => `${p.forma === "Crédito" || p.forma === "Débito" ? `Cartão de ${p.forma}` : p.forma} (${brl(p.valor)})`)
                  .join(", ")}
              </p>
            )}
          </div>
        </Quadro>
        {mostrarGarantiaGeral && (
          <Quadro titulo={isOS ? "Garantia geral" : "Validade"}>
            {isOS ? <p>Garantia: {o.garantia}</p> : <p>{validadeTexto}</p>}
          </Quadro>
        )}
        <div className="mt-12 grid break-inside-avoid grid-cols-3 gap-8 text-center text-xs">
          {assinaturas.map((a) => (
            <div key={a.titulo}>
              <div className="border-t border-black pt-1 font-semibold">{a.titulo}</div>
              <div className="min-h-4 text-[10px] text-neutral-600">{a.nome}</div>
            </div>
          ))}
        </div>

        <footer className="mt-6 border-t border-neutral-300 pt-2 text-center text-[10px] text-neutral-600">
          {EMPRESA.nomeFantasia} — documento gerado em{" "}
          <span suppressHydrationWarning>
            {agora.toLocaleDateString("pt-BR")}, {agora.toLocaleTimeString("pt-BR")}
          </span>
        </footer>
      </article>
    </div>
  );
}