/**
 * O token da sessão foi emitido antes da última troca de senha? Então não vale mais.
 *
 * `emitidoEm` (segundos) é gravado no token só no login: o `iat` do Auth.js é renovado a cada requisição e não
 * serve para isto. A comparação é em segundos para o token novo de quem acabou de trocar a senha (emitido no
 * mesmo segundo) continuar valendo. Token sem `emitidoEm` é de antes desta versão: só cai se a senha mudou.
 */
export function tokenAnteriorASenha(emitidoEm: number | undefined, senhaAlteradaEm: Date | null): boolean {
  if (!senhaAlteradaEm) return false;
  if (emitidoEm === undefined) return true;
  return Math.floor(senhaAlteradaEm.getTime() / 1000) > emitidoEm;
}
