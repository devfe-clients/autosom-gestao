const pad = (n: number) => String(n).padStart(2, "0");
const SO_DIA = /^\d{4}-\d{2}-\d{2}$/;

/** ISO (ou "AAAA-MM-DD") → dia no fuso LOCAL, no formato do <input type="date">. Sem argumento = hoje. */
export function diaLocal(iso?: string): string {
  if (iso && SO_DIA.test(iso)) return iso;
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Troca o dia de uma data mantendo o horário de "base" (ou o horário atual, se não houver base). */
export function diaParaISO(dia: string, base?: string): string {
  const ref = base ? new Date(SO_DIA.test(base) ? `${base}T12:00:00` : base) : new Date();
  const r = Number.isNaN(ref.getTime()) ? new Date() : ref;
  if (!SO_DIA.test(dia)) return r.toISOString();
  const [a, m, d] = dia.split("-").map(Number);
  r.setFullYear(a!, m! - 1, d!);
  return r.toISOString();
}