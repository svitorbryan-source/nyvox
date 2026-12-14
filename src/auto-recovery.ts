import { Events } from 'discord.js';
import type { Client } from 'discord.js';

export type RecoveryTask = {
  name: string;
  run: () => Promise<unknown> | unknown;
};

export function startAutoRecovery(
  client: Client,
  tasks: readonly RecoveryTask[],
  intervalMs = 120_000
): () => void {
  let running = false;
  let stopped = false;

  const run = async (reason: string) => {
    if (stopped || running || !client.isReady()) return;
    running = true;
    const started = Date.now();
    const failures: string[] = [];

    try {
      for (const task of tasks) {
        try {
          await task.run();
        } catch (error) {
          failures.push(task.name);
          console.error(
            '[Auto-Recovery] ' + task.name + ': ' +
            (error instanceof Error ? error.name : 'falha')
          );
        }
      }
      const duration = Date.now() - started;
      if (failures.length) {
        console.warn(
          '[Auto-Recovery] ' + reason + ': ' + failures.length +
          '/' + tasks.length + ' tarefas falharam em ' + duration + 'ms.'
        );
      } else {
        console.log(
          '[Auto-Recovery] ' + reason + ': ' + tasks.length +
          ' verificações concluídas em ' + duration + 'ms.'
        );
      }
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => { void run('verificação de 2 minutos'); }, intervalMs);
  timer.unref();
  const onResume = () => { void run('reconexão do Gateway'); };
  client.on(Events.ShardResume, onResume);
  client.once(Events.ClientReady, () => { void run('inicialização'); });
  if (client.isReady()) void run('inicialização');

  return () => {
    stopped = true;
    clearInterval(timer);
    client.off(Events.ShardResume, onResume);
  };
}
