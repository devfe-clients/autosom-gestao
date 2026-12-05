import { useEmpresa } from "@/lib/empresa";
import type { Cliente, Veiculo } from "@/lib/schemas";

export function FichaOficina({ cliente, veiculo, data, servicoSolicitado }: {
  cliente: Cliente | undefined;
  veiculo: Veiculo | undefined;
  data: string;
  servicoSolicitado: string;
}) {
  const EMPRESA = useEmpresa();
  const servicos = servicoSolicitado
    .split("\n")
    .map((l) => l.trim().replace(/^[•\-*]\s*/, ""))
    .filter(Boolean);
  const linhas = servicos.length ? servicos : ["", "", ""];
  const carro = [veiculo?.modelo, veiculo?.cor].filter(Boolean).join(" ") || "—";

  return (
    <div className="area-impressao hidden print:block">
      <div className="max-w-[130mm] p-2 text-black">
        <h1 className="border-b-2 border-black pb-1 text-base font-extrabold uppercase">
          {EMPRESA.nomeFantasia} - FICHA DE SERVIÇO
        </h1>
        <p className="mt-2 text-sm leading-relaxed">
          Veículo: <strong>{carro}</strong> | Placa: <strong>{veiculo?.placa || "—"}</strong> | Data: <strong>{data}</strong> | Cliente: <strong>{cliente?.nome || "—"}</strong>
        </p>
        <h2 className="mt-3 text-sm font-bold">SERVIÇOS SOLICITADOS:</h2>
        <ul className="mt-1 space-y-2 text-sm">
          {linhas.map((s, i) => (
            <li key={i} className="flex break-inside-avoid items-start gap-2">
              <span className="mt-0.5 inline-block h-4 w-4 shrink-0 border-2 border-black" />
              <span className={s ? "" : "min-w-0 flex-1 border-b border-neutral-500"}>{s || "\u00A0"}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}