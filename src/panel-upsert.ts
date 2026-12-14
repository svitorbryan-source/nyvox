import { Message, TextChannel } from 'discord.js';

type PanelPayload = {
  components: unknown[];
  files?: unknown[];
  flags?: number;
  allowedMentions?: unknown;
};

/**
 * Atualiza um painel do Nyvox sem criar cópias.
 * Só reutiliza/remove mensagens do próprio bot que contenham o marcador do painel.
 */
export async function upsertOwnedPanel(
  channel: TextChannel,
  marker: string,
  knownMessageId: string | null | undefined,
  payload: PanelPayload,
): Promise<Message> {
  const botId = channel.client.user?.id;
  if (!botId) throw new Error('Cliente Discord ainda não está pronto.');

  const recent = await channel.messages.fetch({ limit: 100 });
  const matches = recent.filter(
    (message) =>
      message.author.id === botId &&
      JSON.stringify(message.components).includes(marker),
  );

  let existing: Message | null = null;
  if (knownMessageId) {
    existing =
      recent.get(knownMessageId) ??
      (await channel.messages.fetch(knownMessageId).catch(() => null));
    if (
      existing &&
      (existing.author.id !== botId ||
        !JSON.stringify(existing.components).includes(marker))
    ) {
      existing = null;
    }
  }

  if (!existing) existing = matches.last() ?? null;

  const posted = existing
    ? await existing.edit({ ...payload, attachments: [] })
    : await channel.send(payload as never);

  const duplicates = matches.filter((message) => message.id !== posted.id);
  for (const duplicate of duplicates.values()) {
    await duplicate.delete().catch(() => undefined);
  }

  return posted;
}
