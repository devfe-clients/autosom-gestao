import { useRef, useState } from "react";
import { Camera, Images, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { enviarFoto, fotosHabilitadas, MAX_FOTOS } from "@/lib/fotos";
import { erroMsg } from "./kit";

function Miniatura({ url, onAbrir, onRemover }: { url: string; onAbrir: (url: string) => void; onRemover: () => void }) {
  return (
    <div className="relative h-24 w-24 overflow-hidden rounded-md border bg-muted">
      <button type="button" className="h-full w-full" onClick={() => onAbrir(url)}>
        <img src={url} alt="Foto da vistoria" className="h-full w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
      </button>
      <Button type="button" size="icon" variant="destructive" className="nao-imprimir absolute right-1 top-1 h-6 w-6" onClick={onRemover} aria-label="Remover foto">
        <Trash2 className="h-3 w-3" />
      </Button>
    </div>
  );
}

export function FotosVistoria({ osId, fotos, onAdicionar, onRemover }: {
  osId: string;
  fotos: string[]; 
  onAdicionar: (novas: string[]) => void;
  onRemover: (url: string) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const entradaCamera = useRef<HTMLInputElement>(null);
  if (!fotosHabilitadas && fotos.length === 0) return null;

  async function adicionar(lista: FileList | null) {
    if (!lista?.length) return;
    const arquivos = Array.from(lista).slice(0, Math.max(0, MAX_FOTOS - fotos.length));
    if (lista.length > arquivos.length) toast.info(`Limite de ${MAX_FOTOS} fotos por vistoria.`);
    setEnviando(true);
    const novas: string[] = [];
    try {
      for (const arquivo of arquivos) novas.push(await enviarFoto(osId, arquivo));
    } catch (e) {
      toast.error(erroMsg(e));
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = "";
      if (entradaCamera.current) entradaCamera.current.value = "";
    }
    if (novas.length) onAdicionar(novas);
  }

  return (
    <div className="mt-4 space-y-2">
      <div className="nao-imprimir flex flex-wrap items-center gap-2">
        <h3 className="mr-1 text-sm font-semibold">Fotos da vistoria ({fotos.length}/{MAX_FOTOS})</h3>
        <input ref={entradaCamera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void adicionar(e.target.files)} />
        <input ref={entrada} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void adicionar(e.target.files)} />
        <Button type="button" size="sm" disabled={enviando || !fotosHabilitadas || fotos.length >= MAX_FOTOS} onClick={() => entradaCamera.current?.click()}>
          <Camera className="mr-1 h-4 w-4" />{enviando ? "Enviando…" : "Tirar foto"}
        </Button>
        <Button type="button" size="sm" variant="secondary" disabled={enviando || !fotosHabilitadas || fotos.length >= MAX_FOTOS} onClick={() => entrada.current?.click()}>
          <Images className="mr-1 h-4 w-4" />Galeria
        </Button>
      </div>
      {fotos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {fotos.map((u) => <Miniatura key={u} url={u} onAbrir={setAberta} onRemover={() => onRemover(u)} />)}
        </div>
      )}
      <Dialog open={!!aberta} onOpenChange={(v) => !v && setAberta(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>Foto da vistoria</DialogTitle></DialogHeader>
          {aberta && <img src={aberta} alt="Foto da vistoria" className="max-h-[75vh] w-full rounded object-contain" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}