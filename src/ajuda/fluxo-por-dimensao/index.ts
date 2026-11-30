import type { DefinicaoAjuda } from "@/ajuda/tipos";
import { CenaPainel } from "./cenas";
import { ROTEIROS } from "./roteiros";

export const ajudaFluxoPorDimensao: DefinicaoAjuda = {
  tituloTela: "Fluxo de caixa por dimensão",
  resumo: "O que entrou e saiu no mês, separado por centro de custo, centro de lucro, safra ou projeto.",
  cenas: { painel: CenaPainel },
  roteiros: ROTEIROS,
  observacoes: [
    "Um título ou lançamento pode ser dividido entre dois ou mais valores da mesma dimensão (botão “Dividir” " +
      "no formulário). Aqui, cada linha recebe só a sua parte: um título de R$ 3.000,00 dividido 50% Lavoura e " +
      "50% Pomar soma R$ 1.500,00 em cada uma, e a soma das linhas continua igual ao total.",
  ],
};
