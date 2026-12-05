import { useColecao } from "./db";

export interface DadosEmpresa {
  id?: string;
  nomeFantasia: string;
  razaoSocial: string;
  cnpj: string;
  endereco: string;
  cidade: string;
  email: string;
  telefone: string;
  slogan: string;
}

export const EMPRESA_PADRAO: DadosEmpresa = {
  nomeFantasia: "Adriano Auto Som",
  razaoSocial: "Dayane Cristina Barbosa Santana",
  cnpj: "41.899.218/0001-07",
  endereco: "Rua Tupi, 840 — Vila Tupi",
  cidade: "Praia Grande/SP",
  email: "dayanecristinabarbosa@gmail.com",
  telefone: "(13) 99139-6310",
  slogan: "Som automotivo e acessórios",
};

export const EMPRESA = EMPRESA_PADRAO;

export function useEmpresa(): DadosEmpresa {
  const { dados } = useColecao<DadosEmpresa>("empresa");
  const cadastrada = dados.find((d) => d.id === "principal") ?? dados[0];
  return cadastrada ? { ...EMPRESA_PADRAO, ...cadastrada } : EMPRESA_PADRAO;
}
