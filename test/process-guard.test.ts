import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createShutdown, describeError, installProcessGuards } from '../src/process-guard.ts';

// Valor fictício com o formato de um token do Discord, montado em tempo de execução
// para que o texto completo não apareça no código-fonte (evita falso positivo de scanners).
const FAKE_TOKEN = ['MTIzNDU2Nzg5MDEyMzQ1Njc4OQ', 'GabcDE', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('.');

test('describeError oculta token do Discord e segredos configurados', () => {
  const secret = 'segredo-super-privado';
  const text = describeError(new Error('falha com ' + FAKE_TOKEN + ' e ' + secret), [secret]);
  assert(!text.includes(FAKE_TOKEN));
  assert(!text.includes(secret));
  assert(text.includes('[oculto]'));
});

test('describeError inclui nome e código, limita o tamanho e trata valores desconhecidos', () => {
  const error = Object.assign(new TypeError('quebrou'), { code: 50013 });
  const text = describeError(error);
  assert(text.startsWith('TypeError [50013]: quebrou'));
  assert(describeError(new Error('x'.repeat(2000))).length <= 400);
  assert.equal(describeError({ qualquer: 'coisa' }), 'Erro não identificado');
  assert.equal(describeError('texto simples'), 'texto simples');
});

test('createShutdown executa uma única vez, isola falhas e usa o código informado', () => {
  const calls: string[] = [];
  const logs: string[] = [];
  const exits: number[] = [];
  const shutdown = createShutdown(
    [
      () => calls.push('a'),
      () => {
        throw new Error('falhou');
      },
      () => calls.push('c'),
    ],
    (code) => exits.push(code),
    (message) => logs.push(message)
  );
  shutdown(1);
  shutdown(0);
  assert.deepEqual(calls, ['a', 'c']);
  assert.deepEqual(exits, [1]);
  assert.equal(logs.length, 1);
  assert(logs[0].includes('falhou'));
});

test('createShutdown usa código 0 por padrão', () => {
  const exits: number[] = [];
  createShutdown([], (code) => exits.push(code))();
  assert.deepEqual(exits, [0]);
});

test('tratadores globais: rejeição só registra; exceção registra e encerra com código 1', () => {
  const proc = new EventEmitter();
  const logs: string[] = [];
  const exits: number[] = [];
  const remove = installProcessGuards({
    proc,
    secrets: [FAKE_TOKEN],
    log: (message) => logs.push(message),
    shutdown: (code) => exits.push(code),
  });
  proc.emit('unhandledRejection', new Error('rejeitou ' + FAKE_TOKEN));
  assert.deepEqual(exits, []);
  assert.equal(logs.length, 1);
  assert(!logs[0].includes(FAKE_TOKEN));
  proc.emit('uncaughtException', new Error('fatal'));
  assert.deepEqual(exits, [1]);
  assert.equal(logs.length, 2);
  remove();
  assert.equal(proc.listenerCount('unhandledRejection'), 0);
  assert.equal(proc.listenerCount('uncaughtException'), 0);
});
