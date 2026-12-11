import { useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Props = {
  valor: number;
  onValor: (valor: number) => void;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  semPrefixo?: boolean;
};

const formatar = (n: number) =>
  n ? n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";

const paraEdicao = (n: number) => (n ? String(Math.round(n * 100) / 100).replace(".", ",") : "");

// Aceita só dígitos e UM separador decimal ("," ou "."), com no máximo 2 casas.
// "1.234,56" (ponto de milhar + vírgula) também é entendido como 1234,56.
function limpar(txt: string) {
  let s = txt.replace(/[^\d.,]/g, "");
  s = s.includes(",") ? s.replace(/\./g, "") : s.replace(/\./g, ",");
  const i = s.indexOf(",");
  if (i >= 0) return s.slice(0, i).slice(0, 9) + "," + s.slice(i + 1).replace(/,/g, "").slice(0, 2);
  return s.slice(0, 9);
}

const paraNumero = (s: string) => {
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

/**
 * Campo de dinheiro estilo Excel:
 * - vazio quando o valor é 0 (sem "0" fixo na frente);
 * - "10" vira R$ 10,00 ao sair do campo; centavos só com vírgula ou ponto (10,50);
 * - enquanto digita, o texto não é reformatado (o cursor não pula).
 */
export function CampoMoeda({ valor, onValor, className, disabled, placeholder = "0,00", semPrefixo }: Props) {
  const [texto, setTexto] = useState<string | null>(null);
  return (
    <div className={cn("relative", className)}>
      {!semPrefixo && (
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
      )}
      <Input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        className={cn("text-right tabular-nums", !semPrefixo && "pl-8")}
        value={texto ?? formatar(valor)}
        onFocus={(e) => {
          const el = e.currentTarget;
          setTexto(paraEdicao(valor));
          requestAnimationFrame(() => el.select());
        }}
        onChange={(e) => {
          const s = limpar(e.target.value);
          setTexto(s);
          onValor(paraNumero(s));
        }}
        onBlur={() => setTexto(null)}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </div>
  );
}