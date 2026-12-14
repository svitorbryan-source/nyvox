import type { EventEmitter } from 'node:events';

// Padrão de token do Discord (id.timestamp.hmac). Nunca deve aparecer em logs.
const TOKEN_SHAPE = /[A-Za-z0-9_-]{23,28}\.[A-Za-z0-9_-]{6,7}\.[A-Za-z0-9_-]{27,}/g;

/**
 * Resume um erro em uma linha segura para log: nome, código, mensagem e o primeiro
 * ponto da pilha. Segredos informados e tokens do Discord são ocultados.
 */
export function describeError(
  error: unknown,
  secrets: readonly (string | undefined)[] = []
): string {
  let text: string;
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    const frame = error.stack
      ?.split('\n')
      .find((line) => line.trim().startsWith('at '))
      ?.trim();
    text =
      error.name +
      (code !== undefined ? ' [' + String(code) + ']' : '') +
      ': ' +
      error.message +
      (frame ? ' | ' + frame : '');
  } else {
    text = typeof error === 'string' ? error : 'Erro não identificado';
  }
  for (const secret of secrets) {
    if (secret && secret.length >= 8) text = text.split(secret).join('[oculto]');
  }
  return text.replace(TOKEN_SHAPE, '[oculto]').replace(/\s+/g, ' ').slice(0, 400);
}

/**
 * Cria um encerramento único e idempotente. Cada etapa roda isolada: se uma falhar,
 * as demais ainda são executadas e o processo termina com o código informado.
 */
export function createShutdown(
  steps: readonly (() => unknown)[],
  exit: (code: number) => void,
  log: (message: string) => void = console.error
): (code?: number) => void {
  let started = false;
  return (code = 0) => {
    if (started) return;
    started = true;
    for (const step of steps) {
      try {
        step();
      } catch (error) {
        log('Falha ao encerrar um recurso: ' + describeError(error));
      }
    }
    exit(code);
  };
}

/**
 * Registra os tratadores globais do processo.
 * - Promessa rejeitada sem tratamento: registra e mantém o bot online.
 * - Exceção não capturada: registra e encerra com código 1, para a hospedagem reiniciar
 *   o bot em um estado limpo.
 * Retorna uma função que remove os tratadores.
 */
export function installProcessGuards(options: {
  shutdown: (code: number) => void;
  secrets?: readonly (string | undefined)[];
  log?: (message: string) => void;
  proc?: EventEmitter;
}): () => void {
  const proc = options.proc ?? process;
  const log = options.log ?? console.error;
  const onRejection = (reason: unknown) =>
    log('Promessa rejeitada sem tratamento: ' + describeError(reason, options.secrets));
  const onException = (error: unknown) => {
    log('Erro fatal não tratado: ' + describeError(error, options.secrets));
    options.shutdown(1);
  };
  proc.on('unhandledRejection', onRejection);
  proc.on('uncaughtException', onException);
  return () => {
    proc.off('unhandledRejection', onRejection);
    proc.off('uncaughtException', onException);
  };
}
