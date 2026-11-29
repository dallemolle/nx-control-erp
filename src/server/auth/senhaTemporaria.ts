import { randomInt } from "node:crypto";

/** Sem 0/O/o, 1/l/I (e i, por parecer com l em algumas fontes): a senha é lida e digitada por uma pessoa. */
export const ALFABETO_SENHA_TEMPORARIA = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

const TAMANHO = 12;

/** Senha da redefinição pelo Administrador. Vale até o primeiro login, quando a pessoa é obrigada a trocá-la. */
export function gerarSenhaTemporaria(): string {
  for (;;) {
    let senha = "";
    for (let i = 0; i < TAMANHO; i++) senha += ALFABETO_SENHA_TEMPORARIA[randomInt(ALFABETO_SENHA_TEMPORARIA.length)];
    if (/[A-Z]/.test(senha) && /[a-z]/.test(senha) && /[0-9]/.test(senha)) return senha;
  }
}
