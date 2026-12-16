import type { Atendimento, ResumoVendas } from "@/lib/financeiro";
import type { Cliente, Veiculo } from "@/lib/schemas";
import { brl, dataBR, dataHoraBR } from "@/lib/calc";
import { useEmpresa } from "@/lib/empresa";

const CSS_IMPRESSAO = `
@page { size: A4 portrait; margin: 10mm; }
@media print {
  .folha-a4, .folha-a4 * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

export function FechamentoCaixaImpressao({
  periodo,
  resumo,
  atendimentos,
  semPagar,
  clientes,
  veiculos,
}: {
  periodo: { de: string; ate: string };
  resumo: ResumoVendas;
  atendimentos: Atendimento[];
  semPagar: Atendimento[];
  clientes: Cliente[];
  veiculos: Veiculo[];
}) {
  const EMPRESA = useEmpresa();
  const getCliente = (id: string, nomePadrao: string) =>
    clientes.find((c) => c.id === id) ?? (nomePadrao ? { nome: nomePadrao, telefone: "" } : undefined);
  const getVeiculo = (id: string) => veiculos.find((v) => v.id === id);

  const ehDiaUnico = periodo.de === periodo.ate;
  const tituloPeriodo = ehDiaUnico
    ? `Data: ${dataBR(periodo.de)}`
    : `Período: ${dataBR(periodo.de)} a ${dataBR(periodo.ate)}`;

  const totalSemPagar = semPagar.reduce((s, a) => s + a.total, 0);

  return (
    <div className="area-impressao folha-a4 hidden print:block bg-white text-black text-xs leading-tight">
      <style>{CSS_IMPRESSAO}</style>

      <header className="flex items-start justify-between border-b-2 border-black pb-3">
        <div className="flex items-center gap-3">
          <img src="/SELO.png" alt={EMPRESA.nomeFantasia} className="h-16 w-16 object-contain" />
          <div>
            <h1 className="text-lg font-extrabold uppercase tracking-wider">{EMPRESA.nomeFantasia}</h1>
            <p className="text-[11px] text-neutral-700">{EMPRESA.razaoSocial} · CNPJ {EMPRESA.cnpj}</p>
            <p className="text-[11px] text-neutral-700">{EMPRESA.endereco} · {EMPRESA.cidade} · Tel: {EMPRESA.telefone}</p>
          </div>
        </div>
        <div className="text-right">
          <span className="inline-block rounded bg-black px-2 py-1 text-xs font-bold uppercase tracking-wider text-white">
            Fechamento de Caixa
          </span>
          <p className="mt-1 font-bold text-sm">{tituloPeriodo}</p>
          <p className="text-[10px] text-neutral-600">Emitido em: {dataHoraBR(new Date().toISOString())}</p>
        </div>
      </header>

      <section className="mt-3">
        <h2 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-neutral-800">
          Resumo Financeiro do Período
        </h2>
        <div className="grid grid-cols-5 gap-2 text-center">
          <div className="rounded border border-neutral-400 bg-neutral-100 p-2">
            <span className="block text-[10px] font-semibold text-neutral-600">BRUTO (ENTROU)</span>
            <strong className="text-sm font-extrabold text-black">{brl(resumo.bruto)}</strong>
            <span className="block text-[9px] text-neutral-600">{resumo.qtd} atendimentos pagos</span>
          </div>
          <div className="rounded border border-neutral-400 bg-neutral-100 p-2">
            <span className="block text-[10px] font-semibold text-neutral-600">PEÇAS (CUSTO)</span>
            <strong className="text-sm font-extrabold text-black">{brl(resumo.custo)}</strong>
            <span className="block text-[9px] text-neutral-600">Venda: {brl(resumo.pecas)}</span>
          </div>
          <div className="rounded border border-neutral-400 bg-neutral-100 p-2">
            <span className="block text-[10px] font-semibold text-neutral-600">SERVIÇOS (MÃO DE OBRA)</span>
            <strong className="text-sm font-extrabold text-black">{brl(resumo.servicos)}</strong>
            <span className="block text-[9px] text-neutral-600">100% mão de obra</span>
          </div>
          <div className="rounded border border-neutral-400 bg-neutral-100 p-2">
            <span className="block text-[10px] font-semibold text-neutral-600">LÍQUIDO (LUCRO)</span>
            <strong className="text-sm font-extrabold text-black">{brl(resumo.liquido)}</strong>
            <span className="block text-[9px] text-neutral-600">Bruto − custo peças</span>
          </div>
          <div className="rounded border border-neutral-400 bg-neutral-100 p-2">
            <span className="block text-[10px] font-semibold text-neutral-600">A RECEBER (PENDENTE)</span>
            <strong className="text-sm font-extrabold text-black">{brl(totalSemPagar)}</strong>
            <span className="block text-[9px] text-neutral-600">{semPagar.length} em aberto</span>
          </div>
        </div>
      </section>

      <section className="mt-3">
        <h2 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-neutral-800">
          Entradas por Forma de Pagamento
        </h2>
        <div className="flex flex-wrap gap-2">
          {Object.keys(resumo.formas).length === 0 ? (
            <p className="text-neutral-500 italic">Nenhum recebimento registrado neste período.</p>
          ) : (
            Object.entries(resumo.formas)
              .sort((a, b) => b[1] - a[1])
              .map(([forma, valor]) => (
                <div key={forma} className="flex items-center gap-2 rounded border border-neutral-400 bg-neutral-50 px-3 py-1.5">
                  <span className="font-semibold text-neutral-800">{forma}:</span>
                  <strong className="text-black">{brl(valor)}</strong>
                </div>
              ))
          )}
        </div>
      </section>

      <section className="mt-3">
        <h2 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-neutral-800">
          Movimentação de Atendimentos ({atendimentos.length})
        </h2>
        {atendimentos.length === 0 ? (
          <p className="text-neutral-500 italic">Nenhum atendimento realizado no período.</p>
        ) : (
          <table className="w-full border-collapse border border-neutral-400 text-[11px]">
            <thead>
              <tr className="bg-neutral-200 text-left">
                <th className="border border-neutral-400 px-1.5 py-1">Nº</th>
                <th className="border border-neutral-400 px-1.5 py-1">Tipo</th>
                <th className="border border-neutral-400 px-1.5 py-1">Data</th>
                <th className="border border-neutral-400 px-1.5 py-1">Cliente</th>
                <th className="border border-neutral-400 px-1.5 py-1">Veículo</th>
                <th className="border border-neutral-400 px-1.5 py-1 text-right">Total</th>
                <th className="border border-neutral-400 px-1.5 py-1 text-center">Situação</th>
              </tr>
            </thead>
            <tbody>
              {atendimentos.map((a) => {
                const c = getCliente(a.clienteId, a.clienteNome);
                const v = getVeiculo(a.veiculoId);
                return (
                  <tr key={`${a.origem}-${a.id}`} className="border-b border-neutral-300">
                    <td className="border border-neutral-400 px-1.5 py-0.5 font-mono font-bold">{a.numero}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5">{a.origem === "os" ? "Ordem de Serviço" : "Balcão (PDV)"}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5">{dataBR(a.data)}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5">{c?.nome || "Consumidor final"}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5">{v ? `${v.marca} ${v.modelo} (${v.placa})` : "—"}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5 text-right font-semibold">{brl(a.total)}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5 text-center">
                      <span className={`inline-block rounded px-1.5 py-0.2 text-[10px] font-bold ${
                        a.situacao === "Pago"
                          ? "bg-neutral-200 text-black"
                          : a.situacao === "A receber"
                          ? "bg-black text-white"
                          : "bg-neutral-100 text-neutral-600"
                      }`}>
                        {a.situacao.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="mt-3 break-inside-avoid">
        <h2 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-neutral-800">
          Valores Pendentes / Quem está devendo no período ({semPagar.length})
        </h2>
        {semPagar.length === 0 ? (
          <div className="rounded border border-neutral-300 bg-neutral-50 p-2 text-neutral-700">
            ✓ Nenhum valor pendente neste período (100% quitado).
          </div>
        ) : (
          <table className="w-full border-collapse border border-neutral-400 text-[11px]">
            <thead>
              <tr className="bg-neutral-200 text-left">
                <th className="border border-neutral-400 px-1.5 py-1">Documento</th>
                <th className="border border-neutral-400 px-1.5 py-1">Cliente</th>
                <th className="border border-neutral-400 px-1.5 py-1">Telefone</th>
                <th className="border border-neutral-400 px-1.5 py-1">Veículo</th>
                <th className="border border-neutral-400 px-1.5 py-1 text-right">Valor em Aberto</th>
              </tr>
            </thead>
            <tbody>
              {semPagar.map((a) => {
                const c = getCliente(a.clienteId, a.clienteNome);
                const v = getVeiculo(a.veiculoId);
                return (
                  <tr key={`pend-${a.id}`} className="border-b border-neutral-300">
                    <td className="border border-neutral-400 px-1.5 py-0.5 font-mono font-bold">{a.numero} ({a.origem === "os" ? "OS" : "PDV"})</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5 font-semibold">{c?.nome || "Não informado"}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5">{c?.telefone || "—"}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5">{v ? `${v.marca} ${v.modelo} (${v.placa})` : "—"}</td>
                    <td className="border border-neutral-400 px-1.5 py-0.5 text-right font-extrabold text-black">{brl(a.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <footer className="mt-8 flex justify-between border-t border-neutral-400 pt-3 text-[10px] text-neutral-600 break-inside-avoid">
        <div>
          <p>Conferido por: ________________________________________________</p>
        </div>
        <div className="text-right">
          <p>Sistema de Gestão Adriano Auto Som</p>
        </div>
      </footer>
    </div>
  );
}
