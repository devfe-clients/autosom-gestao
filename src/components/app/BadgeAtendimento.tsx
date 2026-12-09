import type { TipoAtendimento } from "@/lib/schemas";

export const ROTULOS_ATENDIMENTO: Record<TipoAtendimento, string> = {
  normal: "Normal",
  retorno: "Retorno / Retrabalho",
  garantia: "Garantia",
};

const ESTILOS = {
  retorno: "border-red-600 bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
  garantia: "border-amber-600 bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
} as const;

export function BadgeAtendimento({ tipo, className = "" }: { tipo?: TipoAtendimento; className?: string }) {
  if (!tipo || tipo === "normal") return null;
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold uppercase tracking-wide [print-color-adjust:exact] ${ESTILOS[tipo]} ${className}`}>
      {tipo === "retorno" ? "Retorno / Retrabalho" : "Garantia"}
    </span>
  );
}