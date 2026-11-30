"use client";

import { Fragment } from "react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Alvo,
  BotaoSimulado,
  CampoSimulado,
  DimensaoSimulada,
  JanelaSimulada,
  SelectSimulado,
} from "@/components/ajuda/campos-simulados";
import { formatarPercentualRateio } from "@/lib/financeiro/rateio";
import type { PropsCena } from "@/ajuda/tipos";
import type { ExemploTitulos } from "./exemplo";

// Espelho de src/app/(dashboard)/financeiro/_titulos/*. Mudou um rótulo ou campo lá? Ajuste aqui também.
// As cenas valem para Contas a pagar e Contas a receber: os rótulos vêm de `tipo` e os dados, do exemplo.

type TipoTela = "PAGAR" | "RECEBER";
type ComExemplo = { tipo: TipoTela; exemplo: ExemploTitulos };

const rotuloContraparte = (tipo: TipoTela) => (tipo === "PAGAR" ? "Fornecedor" : "Cliente");
const sufixo = (tipo: TipoTela) => (tipo === "PAGAR" ? "a pagar" : "a receber");
const VARIANTE_STATUS: Record<string, "default" | "secondary" | "destructive"> = {
  PAGO: "default",
  VENCIDO: "destructive",
};

function BarraDeFiltros({ tipo, valores }: PropsCena & Pick<ComExemplo, "tipo">) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <SelectSimulado
        alvo="lista.filtro.classificacao"
        compacto
        rotulo="Classificação"
        valor={valores["lista.filtro.classificacao"] || "Todas"}
        className="w-40"
      />
      <SelectSimulado
        alvo="lista.filtro.categoria"
        compacto
        rotulo="Categoria"
        valor={valores["lista.filtro.categoria"] || "Todas"}
        className="w-48"
      />
      <SelectSimulado
        alvo="lista.filtro.fornecedor"
        compacto
        rotulo={rotuloContraparte(tipo)}
        valor={valores["lista.filtro.fornecedor"] || "Todos"}
        className="w-48"
      />
      <SelectSimulado compacto rotulo="Centro de custo" valor="Todos" className="w-48" />
      <SelectSimulado compacto rotulo="Centro de lucro" valor="Todos" className="w-48" />
      <SelectSimulado compacto rotulo="Safra" valor="Todas" className="w-48" />
      <SelectSimulado compacto rotulo="Projeto" valor="Todos" className="w-48" />
      <SelectSimulado
        alvo="lista.filtro.status"
        compacto
        rotulo="Status"
        valor={valores["lista.filtro.status"] || "Todos os status"}
        className="w-48"
      />
      <CampoSimulado
        alvo="lista.filtro.vencimentoDe"
        compacto
        rotulo="Vencimento de"
        valor={valores["lista.filtro.vencimentoDe"]}
        placeholder="dd/mm/aaaa"
        className="w-40"
      />
      <CampoSimulado
        alvo="lista.filtro.vencimentoAte"
        compacto
        rotulo="Vencimento até"
        valor={valores["lista.filtro.vencimentoAte"]}
        placeholder="dd/mm/aaaa"
        className="w-40"
      />
      <BotaoSimulado alvo="lista.filtro.limpar" variant="outline" size="sm">
        Limpar filtros
      </BotaoSimulado>
    </div>
  );
}

function Detalhe({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex gap-1">
      <dt className="text-muted-foreground">{rotulo}:</dt>
      <dd>{valor}</dd>
    </div>
  );
}

/**
 * A baixa da parcela 1: pendente (roteiro de pagamento), aprovada (com Estornar), já estornada, rejeitada em
 * aberto (com Dispensar) ou rejeitada e dispensada.
 */
function BaixaDoExemplo({ estado, exemplo }: { estado: string; exemplo: ExemploTitulos }) {
  const { baixa } = exemplo;
  const estornada = estado === "estornada";
  const pendente = estado === "pendente";
  if (estado === "rejeitada" || estado === "dispensada") {
    return (
      <div className="space-y-1 text-sm">
        <div className="text-xs font-medium text-muted-foreground">Baixas</div>
        {estado === "dispensada" ? (
          <Alvo nome="lista.p1.baixa" className="p-1 text-xs text-muted-foreground">
            {`Baixa de ${baixa.data} · ${baixa.valorFormatado} · rejeitada por ${baixa.rejeitadaPor}: ` +
              `${baixa.motivoRejeicao} · dispensada por ${baixa.registradaPor}: ${baixa.motivoDispensa}`}
          </Alvo>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-2">
            <Alvo nome="lista.p1.baixa" className="p-1">
              <p>
                {`Baixa de ${baixa.data} · ${exemplo.conta} · `}
                <span className="font-medium">{baixa.valorFormatado}</span>
                {` (${baixa.ajuste})`}
                <Badge variant="destructive" className="ml-2">
                  Rejeitada
                </Badge>
              </p>
              <p className="text-xs text-muted-foreground">{`registrada por ${baixa.registradaPor}`}</p>
              <p className="text-xs">
                {`rejeitada por ${baixa.rejeitadaPor} em ${baixa.rejeitadaEm}: ${baixa.motivoRejeicao}`}
              </p>
            </Alvo>
            <BotaoSimulado alvo="lista.p1.dispensar" variant="outline" size="sm">
              Dispensar
            </BotaoSimulado>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-1 text-sm">
      <div className="text-xs font-medium text-muted-foreground">Baixas</div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Alvo nome="lista.p1.baixa" className={estornada ? "p-1 text-muted-foreground" : "p-1"}>
          <p>
            {`Baixa de ${baixa.data} · ${pendente ? exemplo.conta : baixa.conta} · `}
            <span className={estornada ? "line-through" : "font-medium"}>{baixa.valorFormatado}</span>
            {` (${baixa.ajuste})`}
            {estornada && (
              <Badge variant="secondary" className="ml-2">
                Estornada
              </Badge>
            )}
            {pendente && (
              <Badge variant="outline" className="ml-2">
                Aguardando aprovação
              </Badge>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {pendente
              ? `registrada por ${baixa.registradaPor} em ${baixa.registradaEm}`
              : `registrada por ${baixa.registradaPor} · aprovada por ${baixa.aprovadaPor}`}
          </p>
          {estornada && (
            <p className="text-xs">{`estornada por ${baixa.estornadaPor} em ${baixa.estornadaEm}: ${baixa.motivoEstorno}`}</p>
          )}
        </Alvo>
        {!estornada && !pendente && (
          <BotaoSimulado alvo="lista.p1.estornar" variant="outline" size="sm">
            Estornar
          </BotaoSimulado>
        )}
      </div>
    </div>
  );
}

function LinhasDoExemplo({ valores, exemplo }: PropsCena & Pick<ComExemplo, "exemplo">) {
  const expandido = valores["lista.linhaExemplo"] === "expandida";
  // Depois de dividir: "Lavoura 50% (R$ 1.500,00) · Pomar 50% (R$ 1.500,00)", como o detalhe real mostra.
  const dividida = valores["lista.rateio"] === "dividido";
  const textoDoRateio = exemplo.rateio.linhas
    .map((l) => `${l.nome} ${formatarPercentualRateio(Number(l.percentual.replace(",", ".")))} (${l.valorFormatado})`)
    .join(" · ");
  // "pendente" (roteiro de pagamento), "aprovada" (parcela 1 paga), "estornada" (volta ao status do exemplo),
  // "rejeitada" (aviso no topo e Dispensar) ou "dispensada" (linha apagada, sem aviso).
  const estadoBaixa = valores["lista.p1.baixa"];
  return (
    <>
      <TableRow className={expandido ? "bg-muted/50" : undefined}>
        <TableCell>
          <Alvo nome="lista.linhaExemplo" className="inline-flex flex-col p-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">{exemplo.documento}</span>
              <Badge variant="outline">Fiscal</Badge>
            </div>
            <div className="text-xs text-muted-foreground">
              {exemplo.tipoComprovante} nº {exemplo.numeroNota} / série {exemplo.serie}
            </div>
          </Alvo>
        </TableCell>
        <TableCell>{exemplo.contraparte}</TableCell>
        <TableCell>{exemplo.categoria}</TableCell>
        <TableCell className="text-right">{exemplo.parcelas.length}</TableCell>
        <TableCell className="text-right">
          <BotaoSimulado variant="outline" size="sm">
            Editar
          </BotaoSimulado>
        </TableCell>
      </TableRow>
      {expandido && (
        <>
          <TableRow className="bg-muted/30">
            <TableCell colSpan={5}>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                <Detalhe rotulo="Emissão" valor={exemplo.emissao} />
                <Detalhe rotulo="Competência" valor={exemplo.competencia} />
                <Detalhe
                  rotulo="Centro de custo"
                  valor={dividida && exemplo.rateio.dimensao === "centroCusto" ? textoDoRateio : (exemplo.centroCusto ?? "—")}
                />
                <Detalhe
                  rotulo="Centro de lucro"
                  valor={dividida && exemplo.rateio.dimensao === "centroLucro" ? textoDoRateio : (exemplo.centroLucro ?? "—")}
                />
                <Detalhe rotulo="Safra" valor={exemplo.safra ?? "—"} />
                <Detalhe rotulo="Projeto" valor="—" />
                <Detalhe rotulo="Conta bancária" valor={exemplo.conta} />
                <Detalhe rotulo="Forma de pagamento" valor={exemplo.formaPagamento} />
                <Detalhe rotulo="Classificação" valor="Fiscal" />
                <Detalhe rotulo="Comprovante" valor={exemplo.tipoComprovante} />
              </dl>
            </TableCell>
          </TableRow>
          {exemplo.parcelas.map((parcela) => {
            const p = `lista.p${parcela.numero}`;
            const paga = parcela.numero === 1 && estadoBaixa === "aprovada";
            const pendente = parcela.numero === 1 && estadoBaixa === "pendente";
            const status = paga ? "PAGO" : parcela.status;
            return (
              <Fragment key={parcela.numero}>
                <TableRow className="bg-muted/30">
                  <TableCell colSpan={3} className="pl-8">
                    Parcela {parcela.numero} — venc. {parcela.vencimento} — valor {parcela.valorFormatado}
                  </TableCell>
                  <TableCell>
                    <Badge variant={VARIANTE_STATUS[status] ?? "secondary"}>{status}</Badge>
                  </TableCell>
                  <TableCell>
                    {!paga && (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <div className="flex items-center gap-1">
                          <CampoSimulado
                            alvo={`${p}.vencimento`}
                            valor={valores[`${p}.vencimento`] ?? parcela.vencimento}
                            className="w-32"
                          />
                          <BotaoSimulado alvo={`${p}.alterar`} variant="outline" size="sm">
                            Alterar vencimento
                          </BotaoSimulado>
                        </div>
                        {pendente ? (
                          <Alvo nome={`${p}.aguardando`} className="p-1 text-xs text-muted-foreground">
                            Baixa aguardando aprovação
                          </Alvo>
                        ) : (
                          <BotaoSimulado alvo={`${p}.baixar`} size="sm">
                            Baixar
                          </BotaoSimulado>
                        )}
                        {parcela.status === "VENCIDO" && !pendente && (
                          <BotaoSimulado alvo={`${p}.renegociar`} variant="outline" size="sm">
                            Renegociar
                          </BotaoSimulado>
                        )}
                        {!pendente && (
                          <BotaoSimulado alvo={`${p}.cancelar`} variant="outline" size="sm">
                            Cancelar
                          </BotaoSimulado>
                        )}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
                {parcela.numero === 1 && estadoBaixa && (
                  <TableRow className="bg-muted/30">
                    <TableCell colSpan={5} className="pl-12">
                      <BaixaDoExemplo estado={estadoBaixa} exemplo={exemplo} />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
          <TableRow className="bg-muted/30">
            <TableCell colSpan={5}>
              <div className="space-y-2 py-2 pl-8 text-sm">
                <div className="font-medium text-muted-foreground">Anexos</div>
                <CampoSimulado placeholder="Escolher arquivo — nenhum arquivo escolhido" className="max-w-sm" />
              </div>
            </TableCell>
          </TableRow>
        </>
      )}
    </>
  );
}

function CenaLista({ tipo, valores, exemplo }: PropsCena & ComExemplo) {
  const semExemplo = valores["lista.tabela"] === "sem-exemplo";
  const filtroRejeitadas = Boolean(valores["lista.filtro.rejeitadas"]);
  const filtrado = Boolean(valores["lista.filtro.fornecedor"]) || filtroRejeitadas;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-lg font-semibold">{tipo === "PAGAR" ? "Contas a pagar" : "Contas a receber"}</p>
          <p className="text-sm text-muted-foreground">Títulos e parcelas {sufixo(tipo)} da filial ativa.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Alvo nome="lista.exportar" className="flex flex-wrap gap-x-3 gap-y-1 p-1 text-sm text-primary">
            <span>Exportar CSV</span>
            <span>Exportar Excel</span>
            <span>Exportar PDF</span>
          </Alvo>
          <BotaoSimulado alvo="lista.novo">Novo título {sufixo(tipo)}</BotaoSimulado>
        </div>
      </div>
      <BarraDeFiltros tipo={tipo} valores={valores} />
      {valores["lista.p1.baixa"] === "rejeitada" && (
        <Alvo
          nome="lista.avisoRejeitadas"
          className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
        >
          <span className="font-medium">1 baixa rejeitada aguardando novo registro.</span> Confira o motivo na
          parcela e lance de novo, ou dispense se não houver o que relançar.
          {!filtroRejeitadas && (
            <>
              {" "}
              <span className="font-medium text-primary">Ver</span>
            </>
          )}
        </Alvo>
      )}
      <div className="space-y-4">
        <div className="flex justify-end">
          <BotaoSimulado alvo="lista.importar" variant="outline">
            Importar CSV
          </BotaoSimulado>
        </div>
        <Alvo nome="lista.tabela">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Documento</TableHead>
                <TableHead>{rotuloContraparte(tipo)}</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead className="text-right">Parcelas</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!filtrado &&
                exemplo.outrosTitulos.map((titulo) => (
                  <TableRow key={titulo.documento}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{titulo.documento}</span>
                        <Badge variant={titulo.classificacao === "Fiscal" ? "outline" : "secondary"}>
                          {titulo.classificacao}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>{titulo.contraparte}</TableCell>
                    <TableCell>{titulo.categoria}</TableCell>
                    <TableCell className="text-right">{titulo.parcelas}</TableCell>
                    <TableCell className="text-right">
                      <BotaoSimulado variant="outline" size="sm">
                        Editar
                      </BotaoSimulado>
                    </TableCell>
                  </TableRow>
                ))}
              {!semExemplo && <LinhasDoExemplo valores={valores} exemplo={exemplo} />}
            </TableBody>
          </Table>
        </Alvo>
      </div>
    </div>
  );
}

function LinhaDeParcela({
  alvo,
  valores,
  vencimento,
  valor,
  removivel,
}: {
  alvo: string;
  valores: PropsCena["valores"];
  vencimento: string;
  valor: string;
  removivel: boolean;
}) {
  const preenchida = valores[alvo] === "preenchida";
  return (
    <Alvo nome={alvo} className="flex items-end gap-2 p-1">
      <CampoSimulado valor={preenchida ? vencimento : undefined} placeholder="dd/mm/aaaa" />
      <CampoSimulado valor={preenchida ? valor : undefined} placeholder="Valor" />
      {removivel && (
        <BotaoSimulado variant="outline" size="sm">
          Remover
        </BotaoSimulado>
      )}
    </Alvo>
  );
}

function CenaNovoTitulo({ tipo, valores, exemplo }: PropsCena & ComExemplo) {
  const comNota = Boolean(valores["novo.tipoComprovante"]);
  const linhas = [1, 2, 3].filter((n) => n === 1 || valores[`novo.parcela${n}`] !== undefined);
  // O roteiro "Dividir" mostra a divisão numa dimensão só; as outras ficam com o link, sem alvo.
  const dimensaoDividida = exemplo.rateio.dimensao;
  const dividido = valores["novo.rateio"] === "dividido";
  const rateioDoExemplo = {
    linhas: exemplo.rateio.linhas,
    alvoLinhas: "novo.rateio",
    alvoTotal: "novo.rateioTotal",
  };
  return (
    <JanelaSimulada titulo="Novo título">
      <SelectSimulado alvo="novo.fornecedor" rotulo={rotuloContraparte(tipo)} valor={valores["novo.fornecedor"]} />
      <CampoSimulado alvo="novo.documento" rotulo="Documento" valor={valores["novo.documento"]} />
      <div className="grid grid-cols-2 gap-4">
        <CampoSimulado alvo="novo.emissao" rotulo="Emissão" valor={valores["novo.emissao"]} placeholder="dd/mm/aaaa" />
        <CampoSimulado
          alvo="novo.competencia"
          rotulo="Competência"
          valor={valores["novo.competencia"]}
          placeholder="dd/mm/aaaa"
        />
      </div>
      <SelectSimulado alvo="novo.categoria" rotulo="Categoria financeira" valor={valores["novo.categoria"]} />
      <div className="grid grid-cols-2 gap-4">
        <DimensaoSimulada
          alvo="novo.centroCusto"
          alvoDividir={dimensaoDividida === "centroCusto" ? "novo.dividir" : undefined}
          rotulo="Centro de custo"
          valor={valores["novo.centroCusto"] ?? "Nenhum"}
          rateio={dimensaoDividida === "centroCusto" && dividido ? rateioDoExemplo : undefined}
        />
        <DimensaoSimulada
          alvo="novo.centroLucro"
          alvoDividir={dimensaoDividida === "centroLucro" ? "novo.dividir" : undefined}
          rotulo="Centro de lucro"
          valor={valores["novo.centroLucro"] ?? "Nenhum"}
          rateio={dimensaoDividida === "centroLucro" && dividido ? rateioDoExemplo : undefined}
        />
        <DimensaoSimulada alvo="novo.safra" rotulo="Safra" valor={valores["novo.safra"] ?? "Nenhuma"} />
        <DimensaoSimulada alvo="novo.projeto" rotulo="Projeto" valor={valores["novo.projeto"] ?? "Nenhum"} />
      </div>
      <SelectSimulado alvo="novo.conta" rotulo="Conta bancária prevista" valor={valores["novo.conta"] ?? "Nenhuma"} />
      <CampoSimulado
        alvo="novo.formaPagamento"
        rotulo="Forma de pagamento"
        valor={valores["novo.formaPagamento"]}
        placeholder="Opcional (ex.: Boleto, PIX)"
      />
      <Separator />
      <p className="text-sm font-medium">Documento fiscal</p>
      <div className="grid grid-cols-2 gap-4">
        <SelectSimulado
          alvo="novo.classificacao"
          rotulo="Classificação"
          valor={valores["novo.classificacao"] ?? exemplo.classificacao}
        />
        <SelectSimulado
          alvo="novo.tipoComprovante"
          rotulo="Tipo de comprovante"
          valor={valores["novo.tipoComprovante"] ?? "Nenhum"}
        />
      </div>
      {comNota && (
        <>
          <div className="grid grid-cols-3 gap-4">
            <CampoSimulado alvo="novo.numeroNota" rotulo="Nº da nota" valor={valores["novo.numeroNota"]} />
            <CampoSimulado alvo="novo.serie" rotulo="Série" valor={valores["novo.serie"]} />
            <CampoSimulado
              alvo="novo.emissaoNota"
              rotulo="Emissão da nota"
              valor={valores["novo.emissaoNota"]}
              placeholder="dd/mm/aaaa"
            />
          </div>
          <Alvo nome="novo.chave" className="space-y-2">
            <CampoSimulado
              rotulo="Chave de acesso"
              valor={valores["novo.chave"]}
              placeholder="44 dígitos (pode colar com espaços)"
            />
            <p className="text-xs text-muted-foreground">
              {valores["novo.chave"] ? "Chave válida" : "Opcional — sem ela o título fica como pendência fiscal"}
            </p>
          </Alvo>
        </>
      )}
      <Alvo nome="novo.parcelas" className="space-y-2">
        <span className="text-sm leading-none font-medium">Parcelas</span>
        {linhas.map((n) => (
          <LinhaDeParcela
            key={n}
            alvo={`novo.parcela${n}`}
            valores={valores}
            vencimento={exemplo.parcelas[n - 1].vencimento}
            valor={exemplo.parcelas[n - 1].valor}
            removivel={linhas.length > 1}
          />
        ))}
        <BotaoSimulado alvo="novo.adicionarParcela" variant="outline" size="sm">
          Adicionar parcela
        </BotaoSimulado>
      </Alvo>
      <BotaoSimulado alvo="novo.salvar" largo>
        Salvar
      </BotaoSimulado>
    </JanelaSimulada>
  );
}

function CenaBaixa({ tipo, valores, exemplo }: PropsCena & ComExemplo) {
  return (
    <JanelaSimulada titulo="Registrar baixa">
      <p className="text-sm">
        <span className="text-muted-foreground">{tipo === "PAGAR" ? "Pagar a" : "Receber de"}:</span>{" "}
        {exemplo.contraparte}
        <span className="block break-all text-muted-foreground">
          {exemplo.dadosBancarios ?? "Sem dados bancários no cadastro."}
        </span>
      </p>
      <div className="grid grid-cols-2 gap-4">
        <CampoSimulado alvo="baixa.data" rotulo="Data" valor={valores["baixa.data"]} placeholder="dd/mm/aaaa" />
        <CampoSimulado alvo="baixa.valorPago" rotulo="Valor pago" valor={valores["baixa.valorPago"]} />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <CampoSimulado alvo="baixa.juros" rotulo="Juros" valor={valores["baixa.juros"] ?? "0"} />
        <CampoSimulado alvo="baixa.multa" rotulo="Multa" valor={valores["baixa.multa"] ?? "0"} />
        <CampoSimulado alvo="baixa.desconto" rotulo="Desconto" valor={valores["baixa.desconto"] ?? "0"} />
      </div>
      {valores["baixa.previa"] ? (
        <Alvo nome="baixa.previa">
          <p className="text-sm text-muted-foreground">{valores["baixa.previa"]}</p>
        </Alvo>
      ) : null}
      <SelectSimulado alvo="baixa.conta" rotulo="Conta bancária" valor={valores["baixa.conta"]} />
      <BotaoSimulado alvo="baixa.registrar" largo>
        Registrar baixa (fica pendente de aprovação)
      </BotaoSimulado>
    </JanelaSimulada>
  );
}

function CenaRenegociar({ valores, exemplo }: PropsCena & Pick<ComExemplo, "exemplo">) {
  const linhas = [1, 2].filter((n) => n === 1 || valores[`reneg.parcela${n}`] !== undefined);
  return (
    <JanelaSimulada titulo="Renegociar parcela">
      <div className="space-y-4">
        {linhas.map((n) => {
          const alvo = `reneg.parcela${n}`;
          const preenchida = valores[alvo] === "preenchida";
          const nova = exemplo.renegociacao[n - 1];
          return (
            <Alvo key={n} nome={alvo} className="flex gap-2 p-1">
              <CampoSimulado valor={preenchida ? nova.vencimento : undefined} placeholder="dd/mm/aaaa" />
              <CampoSimulado valor={preenchida ? nova.valor : undefined} placeholder="Valor" />
            </Alvo>
          );
        })}
        <BotaoSimulado alvo="reneg.adicionar" variant="outline" size="sm">
          Adicionar nova parcela
        </BotaoSimulado>
        <BotaoSimulado alvo="reneg.confirmar" largo>
          Confirmar renegociação
        </BotaoSimulado>
      </div>
    </JanelaSimulada>
  );
}

function CenaEstornar({ valores, exemplo }: PropsCena & Pick<ComExemplo, "exemplo">) {
  const { baixa } = exemplo;
  return (
    <JanelaSimulada titulo="Estornar baixa">
      <Alvo nome="estorno.resumo" className="space-y-2 p-1">
        <p>{`Baixa de ${baixa.data} · ${baixa.conta} · ${baixa.valorFormatado}`}</p>
        <p className="text-muted-foreground">
          {`O lançamento sai da conta ${baixa.conta} e a parcela volta a ficar em aberto. ` +
            "A baixa continua no histórico como estornada."}
        </p>
      </Alvo>
      <CampoSimulado
        alvo="estorno.motivo"
        rotulo="Motivo"
        valor={valores["estorno.motivo"]}
        placeholder="Ex.: lançada na conta errada"
      />
      <div className="flex gap-2">
        <BotaoSimulado variant="outline" largo>
          Cancelar
        </BotaoSimulado>
        <BotaoSimulado alvo="estorno.confirmar" variant="destructive" largo>
          Estornar baixa
        </BotaoSimulado>
      </div>
    </JanelaSimulada>
  );
}

function CenaDispensar({ valores, exemplo }: PropsCena & Pick<ComExemplo, "exemplo">) {
  const { baixa } = exemplo;
  return (
    <JanelaSimulada titulo="Dispensar rejeição">
      <Alvo nome="dispensa.resumo" className="space-y-2 p-1">
        <p>{`Baixa de ${baixa.data} · ${exemplo.conta} · ${baixa.valorFormatado}`}</p>
        <p className="text-muted-foreground">{`Rejeitada por ${baixa.rejeitadaPor}: ${baixa.motivoRejeicao}`}</p>
        <p className="text-muted-foreground">
          O aviso de baixa rejeitada some e a parcela continua como está. Se o pagamento aconteceu, registre a baixa de
          novo em vez de dispensar.
        </p>
      </Alvo>
      <CampoSimulado
        alvo="dispensa.motivo"
        rotulo="Por que não vai lançar de novo?"
        valor={valores["dispensa.motivo"]}
        placeholder="Ex.: o pagamento não aconteceu"
      />
      <div className="flex gap-2">
        <BotaoSimulado variant="outline" largo>
          Cancelar
        </BotaoSimulado>
        <BotaoSimulado alvo="dispensa.confirmar" largo>
          Dispensar
        </BotaoSimulado>
      </div>
    </JanelaSimulada>
  );
}

/** As cenas de uma tela de títulos (pagar ou receber), preenchidas com o exemplo dela. */
export function criarCenas(tipo: TipoTela, exemplo: ExemploTitulos) {
  return {
    lista: function Lista(props: PropsCena) {
      return <CenaLista {...props} tipo={tipo} exemplo={exemplo} />;
    },
    novoTitulo: function NovoTitulo(props: PropsCena) {
      return <CenaNovoTitulo {...props} tipo={tipo} exemplo={exemplo} />;
    },
    baixa: function Baixa(props: PropsCena) {
      return <CenaBaixa {...props} tipo={tipo} exemplo={exemplo} />;
    },
    renegociar: function Renegociar(props: PropsCena) {
      return <CenaRenegociar {...props} exemplo={exemplo} />;
    },
    estornar: function Estornar(props: PropsCena) {
      return <CenaEstornar {...props} exemplo={exemplo} />;
    },
    dispensar: function Dispensar(props: PropsCena) {
      return <CenaDispensar {...props} exemplo={exemplo} />;
    },
  };
}
