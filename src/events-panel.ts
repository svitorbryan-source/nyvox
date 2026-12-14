import {
  ActionRowBuilder,
  ChannelType,
  PermissionFlagsBits as P,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  Message,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextChannel,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const STATE_FILE = process.env.EVENTS_STATE_PATH?.trim() || './data/events-state.json';

const OWNER_IDS = new Set([
  '1470421990744784978',
  '808786374294896691',
  '1339727259300397178',
]);

const BTN_REQUEST = 'events:btn:request';
const BTN_MY_ORDERS = 'events:btn:my_orders';
const BTN_ACTIVE = 'events:btn:active';
const BTN_APPROVE_PREFIX = 'events:order:approve:';
const BTN_REJECT_PREFIX = 'events:order:reject:';
const MODAL_REQUEST = 'events:modal:request';
const INPUT_TITLE = 'events:input:title';
const INPUT_IDEA = 'events:input:idea';
const INPUT_PRIZE = 'events:input:prize';

export interface ActiveEventItem {
  id: string;
  title: string;
  details: string;
  prize?: string;
}

interface EventOrder {
  id: string;
  userId: string;
  title: string;
  idea: string;
  prize: string;
  status: 'Pendente' | 'Aprovado' | 'Recusado';
  createdAt: string;
}

interface EventsState {
  channelId: string | null;
  messageId?: string | null;
  bannerAsset?: string;
  pendingChannelId: string | null;
  pendingMessageId?: string | null;
  bannerUrl?: string;
  orders: EventOrder[];
  activeEvents: ActiveEventItem[];
}

function isOwner(userId: string): boolean {
  return OWNER_IDS.has(userId);
}

function loadState(): EventsState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as Partial<EventsState>;
      return {
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
        messageId: typeof parsed.messageId === 'string' ? parsed.messageId : null,
        bannerAsset: typeof parsed.bannerAsset === 'string' ? parsed.bannerAsset : undefined,
        pendingChannelId:
          typeof parsed.pendingChannelId === 'string' ? parsed.pendingChannelId : null,
        pendingMessageId: typeof parsed.pendingMessageId === 'string' ? parsed.pendingMessageId : null,
        bannerUrl: typeof parsed.bannerUrl === 'string' ? parsed.bannerUrl : undefined,
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        activeEvents: Array.isArray(parsed.activeEvents) ? parsed.activeEvents : [],
      };
    }
  } catch (err) {
    console.error('[Eventos] Falha ao carregar estado:', err);
  }
  return {
    channelId: null,
    messageId: null,
    bannerAsset: undefined,
    pendingChannelId: null,
    pendingMessageId: null,
    bannerUrl: undefined,
    orders: [],
    activeEvents: [],
  };
}

function saveState(state: EventsState): void {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[Eventos] Falha ao salvar estado:', err);
  }
}

let state: EventsState = loadState();

export function restoreEventsPanelLocation(channelId: string, messageId: string): boolean {
  if (state.channelId || !/^\d{17,20}$/.test(channelId) || !/^\d{17,20}$/.test(messageId)) return false;
  state.channelId = channelId;
  state.messageId = messageId;
  saveState(state);
  return state.channelId === channelId && state.messageId === messageId;
}

export function getActiveEvents(): ActiveEventItem[] {
  return [...state.activeEvents];
}

export function buildEventsPanel(bannerUrl?: string): ContainerBuilder {
  const container = new ContainerBuilder();

  if (bannerUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('Eventos da Comunidade')
      )
    );
  }

  return container
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '## Eventos da Comunidade',
          'Participe de eventos, desafios e quizzes ou envie sua própria ideia de evento ou sorteio.',
        ].join('\n')
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '### Como funciona',
          '**01 ·** Clique em **Pedir Evento** e informe a ideia e o prêmio.',
          '**02 ·** Aguarde a análise da equipe nos pedidos pendentes.',
          '**03 ·** Entre nos eventos ativos gratuitamente.',
        ].join('\n')
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small)
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(BTN_REQUEST)
          .setLabel('Pedir Evento')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(BTN_MY_ORDERS)
          .setLabel('Meus Pedidos')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(BTN_ACTIVE)
          .setLabel('Eventos Ativos')
          .setStyle(ButtonStyle.Secondary)
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Participação gratuita. Proibido spam, automação ou abuso de recompensas.'
      )
    );
}

function buildPendingOrderCard(order: EventOrder): ContainerBuilder {
  const container = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        `### Pedido #${order.id} · ${order.title}`,
        order.idea,
        `Autor: <@${order.userId}> · Prêmio: ${order.prize} · Status: **${order.status}**`,
      ].join('\n')
    )
  );

  if (order.status === 'Pendente') {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${BTN_APPROVE_PREFIX}${order.id}`)
          .setLabel('Aprovar')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`${BTN_REJECT_PREFIX}${order.id}`)
          .setLabel('Recusar')
          .setStyle(ButtonStyle.Secondary)
      )
    );
  }

  return container;
}

function isImageAttachment(url: string, contentType: string | null): boolean {
  if (contentType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url);
}

async function persistBannerAttachment(att: { url: string; name: string; contentType: string | null }): Promise<string> {
  const response = await fetch(att.url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Falha ao baixar banner (${response.status}).`);
  const contentType = (response.headers.get('content-type') || att.contentType || '').split(';')[0].trim().toLowerCase();
  const extension = contentType === 'image/jpeg' || contentType === 'image/jpg' ? 'jpg'
    : contentType === 'image/png' ? 'png'
    : contentType === 'image/webp' ? 'webp'
    : contentType === 'image/gif' ? 'gif'
    : null;
  if (!extension) throw new Error('O banner precisa ser PNG, JPG, WEBP ou GIF.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024) throw new Error('O banner está vazio ou ultrapassa 10 MB.');
  const directory = join(dirname(STATE_FILE), 'banners');
  mkdirSync(directory, { recursive: true });
  const destination = join(directory, 'eventos-banner.' + extension);
  writeFileSync(destination, bytes);
  return destination;
}

export async function handleEventsPrefix(message: Message): Promise<boolean> {
  if (!message.guild) return false;
  const trimmed = message.content.trim();

  if (/^\.\s*eventos\s+pendentes\s*$/i.test(trimmed)) {
    if (!isOwner(message.author.id)) return true;
    if (!message.channel.isTextBased() || !('send' in message.channel)) return true;

    state.pendingChannelId = message.channel.id;
    saveState(state);

    const painel = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '### Canal de Pedidos Pendentes',
          `Pedidos enviados em **Pedir Evento** aparecerão aqui em <#${state.pendingChannelId}>.`,
        ].join('\n')
      )
    );

    const oldPending = state.pendingMessageId ? await (message.channel as TextChannel).messages.fetch(state.pendingMessageId).catch(() => null) : null;
    const pendingPosted = await (message.channel as TextChannel).send({
      components: [painel],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    state.pendingMessageId = pendingPosted.id;
    saveState(state);
    if (oldPending?.author.id === message.client.user?.id) await oldPending.delete().catch(() => {});

    const pendentes = state.orders.filter((o) => o.status === 'Pendente');
    for (const order of pendentes) {
      await (message.channel as TextChannel).send({
        components: [buildPendingOrderCard(order)],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    }

    return true;
  }

  const match = /^\.\s*eventos(?:\s+(https?:\/\/\S+))?\s*$/i.exec(trimmed);
  if (!match) return false;

  if (!isOwner(message.author.id)) return true;
  if (!message.channel.isTextBased() || !('send' in message.channel)) return true;

  const attachedImage = message.attachments.find((att) =>
    isImageAttachment(att.url, att.contentType)
  );
  const customUrl = match[1];
  const files: AttachmentBuilder[] = [];
  let bannerSource: string | undefined;

  if (attachedImage) {
    state.bannerAsset = await persistBannerAttachment(attachedImage);
    state.bannerUrl = undefined;
  } else if (customUrl) {
    state.bannerAsset = undefined;
    state.bannerUrl = customUrl;
  } else if ((!state.bannerAsset || !existsSync(state.bannerAsset)) && !state.bannerUrl) {
    state.bannerAsset = existsSync('assets/eventos-banner.png') ? 'assets/eventos-banner.png' : undefined;
  }

  if (state.bannerAsset && existsSync(state.bannerAsset)) {
    const filename = basename(state.bannerAsset);
    files.push(new AttachmentBuilder(state.bannerAsset, { name: filename }));
    bannerSource = `attachment://${filename}`;
  } else if (state.bannerUrl) {
    bannerSource = state.bannerUrl;
  }

  const container = buildEventsPanel(bannerSource);

  const sentMessage = await (message.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  state.channelId = sentMessage.channelId;
  state.messageId = sentMessage.id;
  saveState(state);

  await message.reply({
    content: `✅ Painel de **Eventos** enviado em <#${state.channelId}>.`,
    allowedMentions: { parse: [] },
  });

  return true;
}

export async function handleEventsButton(interaction: ButtonInteraction): Promise<boolean> {
  if (interaction.customId === BTN_REQUEST) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_REQUEST)
      .setTitle('Pedir Evento ou Sorteio');

    const titleInput = new TextInputBuilder()
      .setCustomId(INPUT_TITLE)
      .setLabel('Nome ou tipo do evento')
      .setPlaceholder('Ex.: Quiz, Torneio, Sorteio')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const ideaInput = new TextInputBuilder()
      .setCustomId(INPUT_IDEA)
      .setLabel('Como vai funcionar?')
      .setPlaceholder('Explique as regras, horário e dinâmica')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true);

    const prizeInput = new TextInputBuilder()
      .setCustomId(INPUT_PRIZE)
      .setLabel('Prêmio proposto (opcional)')
      .setPlaceholder('Ex.: Cargo, moedas ou nenhum')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(titleInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(ideaInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(prizeInput)
    );

    await interaction.showModal(modal);
    return true;
  }

  if (interaction.customId === BTN_MY_ORDERS) {
    const userOrders = state.orders.filter((o) => o.userId === interaction.user.id);
    const body =
      userOrders.length > 0
        ? userOrders
            .slice(-5)
            .reverse()
            .map(
              (o) =>
                `**#${o.id} · ${o.title}** — **${o.status}**${
                  o.prize ? ` · Prêmio: ${o.prize}` : ''
                }`
            )
            .join('\n')
        : 'Você ainda não enviou nenhum pedido de evento.';

    const replyContainer = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        ['### Meus Pedidos de Evento', body].join('\n')
      )
    );

    await interaction.reply({
      components: [replyContainer],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (interaction.customId === BTN_ACTIVE) {
    const body =
      state.activeEvents.length > 0
        ? state.activeEvents
            .map(
              (ev, idx) =>
                `**0${idx + 1} · ${ev.title}** — ${ev.details}${
                  ev.prize ? ` · Prêmio: ${ev.prize}` : ''
                }`
            )
            .join('\n')
        : 'Não há eventos ativos no momento.';

    const replyContainer = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        ['### Eventos Ativos', body].join('\n')
      )
    );

    await interaction.reply({
      components: [replyContainer],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  const isApprove = interaction.customId.startsWith(BTN_APPROVE_PREFIX);
  const isReject = interaction.customId.startsWith(BTN_REJECT_PREFIX);
  if (isApprove || isReject) {
    if (!isOwner(interaction.user.id)) {
      await interaction.reply({
        content: 'Apenas os donos podem gerenciar pedidos de evento.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const id = interaction.customId.slice(
      isApprove ? BTN_APPROVE_PREFIX.length : BTN_REJECT_PREFIX.length
    );
    const order = state.orders.find((o) => o.id === id);
    if (!order) {
      await interaction.reply({
        content: 'Pedido não encontrado.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (isApprove) {
      order.status = 'Aprovado';
      if (!state.activeEvents.some((ev) => ev.id === order.id)) {
        state.activeEvents.push({
          id: order.id,
          title: order.title,
          details: order.idea,
          prize: order.prize,
        });
      }
    } else {
      order.status = 'Recusado';
    }

    saveState(state);

    await interaction.update({
      components: [buildPendingOrderCard(order)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    return true;
  }

  return false;
}

export async function handleEventsModal(interaction: ModalSubmitInteraction): Promise<boolean> {
  if (interaction.customId !== MODAL_REQUEST) return false;

  const title = interaction.fields.getTextInputValue(INPUT_TITLE).trim();
  const idea = interaction.fields.getTextInputValue(INPUT_IDEA).trim();
  const prize = interaction.fields.getTextInputValue(INPUT_PRIZE).trim() || 'Sem prêmio definido';

  const order: EventOrder = {
    id: String(state.orders.length + 1).padStart(3, '0'),
    userId: interaction.user.id,
    title,
    idea,
    prize,
    status: 'Pendente',
    createdAt: new Date().toISOString(),
  };

  state.orders.push(order);
  saveState(state);

  if (state.pendingChannelId && interaction.guild) {
    const ch = await interaction.guild.channels
      .fetch(state.pendingChannelId)
      .catch(() => null);
    if (ch && ch.isTextBased() && 'send' in ch) {
      await (ch as TextChannel).send({
        components: [buildPendingOrderCard(order)],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    }
  }

  const confirmContainer = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        '### Pedido enviado para análise',
        `Protocolo: **#${order.id}** · Evento: **${order.title}**`,
        'Seu pedido foi enviado para a análise da equipe.',
      ].join('\n')
    )
  );

  await interaction.reply({
    components: [confirmContainer],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  });

  return true;
}


export async function refreshEventsPanel(client: import('discord.js').Client) {
  if (!client.isReady()) return false;
  let updated = false;
  const locate = async (id: string) => {
    for (const candidate of client.guilds.cache.values()) {
      const found = await candidate.channels.fetch(id, { force: true }).catch(() => null);
      if (found?.type === ChannelType.GuildText) return { guild: candidate, channel: found };
    }
    return null;
  };

  if (state.channelId) {
    try {
      const located = await locate(state.channelId);
      if (located) {
        const { guild, channel } = located;
        const me = guild.members.me ?? await guild.members.fetchMe();
        const permissions = channel.permissionsFor(me);
        if (permissions?.has([P.ViewChannel, P.SendMessages, P.ReadMessageHistory])) {
          let old = state.messageId ? await channel.messages.fetch(state.messageId).catch(error => {
            if (error && typeof error === 'object' && 'code' in error && Number(error.code) === 10008) return null;
            throw error;
          }) : null;
          if (!state.messageId) {
            const recent = await channel.messages.fetch({ limit: 100 });
            old = recent.find(message => message.author.id === client.user?.id && JSON.stringify(message.components).includes('events:btn:request')) ?? null;
          }
          if (!old || old.author.id === client.user?.id) {
            const files: AttachmentBuilder[] = [];
            let banner = state.bannerUrl;
            if (state.bannerAsset && existsSync(state.bannerAsset)) {
              const filename = basename(state.bannerAsset);
              files.push(new AttachmentBuilder(state.bannerAsset, { name: filename }));
              banner = 'attachment://' + filename;
            }
            if (!files.length || permissions.has(P.AttachFiles)) {
              const payload = { components: [buildEventsPanel(banner)], files, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
              const posted = old ? await old.edit({ ...payload, attachments: [] }) : await channel.send(payload);
              state.messageId = posted.id;
              state.channelId = posted.channelId;
              saveState(state);
              updated = true;
            }
          }
        }
      }
    } catch (error) {
      console.warn('[Auto-Recovery] Painel de eventos indisponível: ' + (error instanceof Error ? error.name : 'falha'));
    }
  }

  if (state.pendingChannelId && state.pendingMessageId) {
    try {
      const located = await locate(state.pendingChannelId);
      if (located) {
        const { guild, channel } = located;
        const me = guild.members.me ?? await guild.members.fetchMe();
        if (channel.permissionsFor(me)?.has([P.ViewChannel, P.SendMessages, P.ReadMessageHistory])) {
          const old = await channel.messages.fetch(state.pendingMessageId).catch(error => {
            if (error && typeof error === 'object' && 'code' in error && Number(error.code) === 10008) return null;
            throw error;
          });
          if (!old || old.author.id === client.user?.id) {
            const panel = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent([
              '### Canal de Pedidos Pendentes',
              `Pedidos enviados em **Pedir Evento** aparecerão aqui em <#${state.pendingChannelId}>.`,
            ].join('\\n')));
            const payload = { components: [panel], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
            const posted = old ? await old.edit({ ...payload, attachments: [] }) : await channel.send(payload);
            state.pendingMessageId = posted.id;
            saveState(state);
            updated = true;
          }
        }
      }
    } catch (error) {
      console.warn('[Auto-Recovery] Painel de pedidos pendentes indisponível: ' + (error instanceof Error ? error.name : 'falha'));
    }
  }
  return updated;
}
