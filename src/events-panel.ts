import {
  ActionRowBuilder,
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
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextChannel,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const STATE_FILE = process.env.EVENTS_STATE_PATH?.trim() || './data/events-state.json';

const BTN_REQUEST = 'events:btn:request';
const BTN_MY_ORDERS = 'events:btn:my_orders';
const BTN_ACTIVE = 'events:btn:active';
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
  bannerUrl?: string;
  orders: EventOrder[];
  activeEvents: ActiveEventItem[];
}

function loadState(): EventsState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as Partial<EventsState>;
      return {
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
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

export function getActiveEvents(): ActiveEventItem[] {
  return [...state.activeEvents];
}

export function addActiveEvent(item: Omit<ActiveEventItem, 'id'>): ActiveEventItem {
  const created: ActiveEventItem = {
    id: String(state.activeEvents.length + 1).padStart(3, '0'),
    ...item,
  };
  state.activeEvents.push(created);
  saveState(state);
  return created;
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
          '**02 ·** Aguarde a análise da equipe — você recebe a resposta na sua DM.',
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

function isImageAttachment(url: string, contentType: string | null): boolean {
  if (contentType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url);
}

export async function handleEventsPrefix(message: Message): Promise<boolean> {
  if (!message.guild || !message.member) return false;
  const match = /^\.\s*eventos(?:\s+(https?:\/\/\S+))?\s*$/i.exec(message.content.trim());
  if (!match) return false;

  if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
    await message.reply({
      content: '❌ Apenas administradores podem usar `.eventos`.',
      allowedMentions: { parse: [] },
    });
    return true;
  }

  if (!message.channel.isTextBased() || !('send' in message.channel)) return true;

  const attachedImage = message.attachments.find((att) =>
    isImageAttachment(att.url, att.contentType)
  );
  const customUrl = match[1];
  const files: AttachmentBuilder[] = [];
  let bannerSource: string | undefined;

  if (attachedImage) {
    const extMatch = /\.(png|jpe?g|webp|gif)/i.exec(attachedImage.name || attachedImage.url);
    const filename = `eventos-banner.${extMatch ? extMatch[1].toLowerCase() : 'png'}`;
    files.push(new AttachmentBuilder(attachedImage.url, { name: filename }));
    bannerSource = `attachment://${filename}`;
  } else if (customUrl) {
    bannerSource = customUrl;
  } else if (existsSync('assets/eventos-banner.png')) {
    files.push(
      new AttachmentBuilder('assets/eventos-banner.png', { name: 'eventos-banner.png' })
    );
    bannerSource = 'attachment://eventos-banner.png';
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
  state.bannerUrl = bannerSource?.startsWith('attachment://') ? undefined : bannerSource;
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

  const confirmContainer = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        '### Pedido enviado para análise',
        `Protocolo: **#${order.id}** · Evento: **${order.title}**`,
        'A equipe vai analisar sua proposta e você receberá a decisão por DM.',
      ].join('\n')
    )
  );

  await interaction.reply({
    components: [confirmContainer],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  });

  return true;
}
