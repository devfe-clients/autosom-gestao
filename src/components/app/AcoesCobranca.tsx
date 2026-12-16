import { toast } from "sonner";
import { MessageCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { linkWhatsApp } from "@/lib/calc";
import { imprimirExtratoCobranca, mensagemCobranca, totalPendencias, type Pendencia } from "@/lib/extrato-cobranca";
import type { Cliente } from "@/lib/schemas";

export function AcoesCobranca({
  cliente,
  pendencias,
  rotuloImprimir = "Imprimir Extrato",
  rotuloZap = "Cobrar no WhatsApp",
}: {
  cliente: Cliente;
  pendencias: Pendencia[];
  rotuloImprimir?: string;
  rotuloZap?: string;
}) {
  const total = totalPendencias(pendencias);
  const mensagem = mensagemCobranca(cliente, pendencias, total);
  const link = linkWhatsApp(cliente.telefone, mensagem);
  function imprimir() {
    if (!imprimirExtratoCobranca(cliente, pendencias, total)) toast.error("Não foi possível abrir a janela de impressão. Libere os pop-ups deste site.");
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" onClick={imprimir}><Printer className="mr-1 h-4 w-4" />{rotuloImprimir}</Button>
      {link ? (
        <Button asChild size="sm"><a href={link} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" />{rotuloZap}</a></Button>
      ) : (
        <Button size="sm" disabled title="Cliente sem telefone válido"><MessageCircle className="mr-1 h-4 w-4" />{rotuloZap}</Button>
      )}
      {(cliente.contatos ?? []).map((ct) => {
        const linkContato = linkWhatsApp(ct.telefone, mensagem);
        return linkContato ? (
          <Button key={ct.id} asChild size="sm" variant="secondary">
            <a href={linkContato} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" />{ct.nome}</a>
          </Button>
        ) : null;
      })}
    </div>
  );
}