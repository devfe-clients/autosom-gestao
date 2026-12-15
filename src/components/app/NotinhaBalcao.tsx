import { brl, dataHoraBR } from "@/lib/calc";
import { useEmpresa } from "@/lib/empresa";
import type { Venda } from "@/lib/schemas";

export function NotinhaBalcao({ venda }: { venda: Venda | null }) {
  const EMPRESA = useEmpresa();
  if (!venda) return null;
  const dinheiro = venda.formaPagamento === "Dinheiro";
  //data real cadastrada da venda (inclusive retroativa); "AAAA-MM-DD" vira meio-dia local para não voltar 1 dia
  const dataVenda = /^\d{4}-\d{2}-\d{2}$/.test(venda.data) ? `${venda.data}T12:00:00` : venda.data;
  return (
    <div className="area-impressao hidden print:block">
      <style>{`
        @page { size: 80mm auto; margin: 0; }
        @media print {
          html, body { width: 80mm !important; margin: 0 !important; padding: 0 !important; }
        }
      `}</style>
      <div className="w-[72mm] max-w-full px-2 py-3 font-mono text-[11px] leading-snug text-black">
        <div className="border-b border-dashed border-black pb-2 text-center">
          <p className="text-sm font-bold uppercase">{EMPRESA.nomeFantasia}</p>
          <p>{EMPRESA.razaoSocial}</p>
          <p>CNPJ {EMPRESA.cnpj}</p>
          <p>{EMPRESA.endereco}</p>
          <p>{EMPRESA.cidade}</p>
          {EMPRESA.telefone && <p>Tel.: {EMPRESA.telefone}</p>}
        </div>

        <div className="border-b border-dashed border-black py-2">
          <p className="text-center font-bold">NOTINHA DE BALCÃO</p>
          <p>Nº {venda.numero}</p>
          <p>Data da venda: {dataHoraBR(dataVenda)}</p>
          {venda.clienteNome && <p>Cliente: {venda.clienteNome}</p>}
          {venda.criadoPorNome && <p>Vendedor: {venda.criadoPorNome}</p>}
        </div>

        <div className="border-b border-dashed border-black py-2">
          {venda.itens.map((i, idx) => {
            const totalBruto = i.quantidade * i.valorUnitario;
            const descItem = i.desconto || 0;
            const totalLiquido = Math.max(0, totalBruto - descItem);
            return (
              <div key={`${i.produtoId}-${idx}`} className="mb-1.5 break-inside-avoid">
                <p className="font-semibold">{i.descricao}</p>
                <p className="text-[9px] leading-tight text-neutral-700">Garantia: {i.garantia || "Sem garantia"}</p>
                <div className="flex justify-between">
                  <span>{i.quantidade} x {brl(i.valorUnitario)}</span>
                  <span>{brl(totalBruto)}</span>
                </div>
                {descItem > 0 && (
                  <div className="flex justify-between text-[10px] text-neutral-800">
                    <span>↳ Desconto item</span>
                    <span>- {brl(descItem)} ({brl(totalLiquido)})</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="space-y-0.5 py-2">
          <div className="flex justify-between"><span>Subtotal</span><span>{brl(venda.subtotal)}</span></div>
          {venda.desconto > 0 && <div className="flex justify-between"><span>Desconto</span><span>- {brl(venda.desconto)}</span></div>}
          <div className="flex justify-between text-sm font-bold"><span>TOTAL</span><span>{brl(venda.total)}</span></div>
          {venda.pagamentosMultiplos && venda.pagamentosMultiplos.length > 0 ? (
            <div className="border-t border-dashed border-black/30 pt-1 mt-1 space-y-0.5">
              <p className="font-semibold text-[10px]">Formas de pagamento:</p>
              {venda.pagamentosMultiplos.map((p, idx) => (
                <div key={idx} className="flex justify-between pl-1">
                  <span>• {p.forma}</span>
                  <span>{brl(p.valor)}</span>
                </div>
              ))}
              {venda.troco > 0 && (
                <div className="flex justify-between font-semibold">
                  <span>Troco</span>
                  <span>{brl(venda.troco)}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex justify-between"><span>Pagamento</span><span>{venda.formaPagamento}</span></div>
          )}
          {!venda.pagamentosMultiplos?.length && dinheiro && (
            <>
              <div className="flex justify-between"><span>Recebido</span><span>{brl(venda.valorRecebido)}</span></div>
              <div className="flex justify-between"><span>Troco</span><span>{brl(venda.troco)}</span></div>
            </>
          )}
          {venda.formaPagamento === "A receber" && <p className="pt-1 font-bold">VALOR A RECEBER: {brl(venda.total)}</p>}
        </div>

        <p className="border-t border-dashed border-black pt-2 text-center text-[10px]">
          Obrigado pela preferência!<br />Documento sem valor fiscal.
        </p>
      </div>
    </div>
  );
}