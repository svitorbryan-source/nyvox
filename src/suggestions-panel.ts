import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits as P,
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

const STATE_FILE =
  process.env.SUGGESTIONS_STATE_PATH?.trim() || './data/suggestions-state.json';

const OWNER_IDS = new Set([
  '1470421990744784978',
  '808786374294896691',
  '1339727259300397178',
]);

const BTN_SEND = 'suggestions:btn:send';
const BTN_MINE = 'suggestions:btn:mine';
const BTN_VOTE_UP_PREFIX = 'suggestions:vote:up:';
const BTN_VOTE_DOWN_PREFIX = 'suggestions:vote:down:';
const BTN_ACCEPT_PREFIX = 'suggestions:accept:';
const MODAL_SEND = 'suggestions:modal:send';
const INPUT_TITLE = 'suggestions:input:title';
const INPUT_DESC = 'suggestions:input:desc';

type SuggestionStatus = 'Em análise' | 'Aceita' | 'Recusada';

interface SuggestionItem {
  id: string;
  authorId: string;
  title: string;
  description: string;
  status: SuggestionStatus;
  upVotes: string[];
  downVotes: string[];
  createdAt: string;
}

interface SuggestionsState {
  channelId: string | null;
  messageId?: string | null;
  bannerAsset?: string;
  bannerUrl?: string;
  items: SuggestionItem[];
}

function isOwner(userId: string): boolean {
  return OWNER_IDS.has(userId);
}

function loadState(): SuggestionsState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(
        readFileSync(STATE_FILE, 'utf8')
      ) as Partial<SuggestionsState>;
      return {
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
        messageId: typeof parsed.messageId === 'string' ? parsed.messageId : null,
        bannerAsset: typeof parsed.bannerAsset === 'string' ? parsed.bannerAsset : undefined,
        bannerUrl: typeof parsed.bannerUrl === 'string' ? parsed.bannerUrl : undefined,
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
    }
  } catch (err) {
    console.error('[Sugestões] Falha ao carregar estado:', err);
  }
  return {
    channelId: null,
    messageId: null,
    bannerAsset: undefined,
    bannerUrl: undefined,
    items: [],
  };
}

function saveState(state: SuggestionsState): void {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[Sugestões] Falha ao salvar estado:', err);
  }
}

let state: SuggestionsState = loadState();

export function restoreSuggestionsPanelLocation(channelId: string, messageId: string): boolean {
  if (state.channelId || !/^\d{17,20}$/.test(channelId) || !/^\d{17,20}$/.test(messageId)) return false;
  state.channelId = channelId;
  state.messageId = messageId;
  saveState(state);
  return state.channelId === channelId && state.messageId === messageId;
}

export function buildSuggestionsPanel(bannerUrl?: string): ContainerBuilder {
  const container = new ContainerBuilder();

  if (bannerUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('Sugestões da Comunidade')
      )
    );
  }

  return container
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '## Sugestões da Comunidade',
          'Envie ideias objetivas para melhorar o servidor e o bot.',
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
          '**01 ·** Clique em **Enviar Sugestão** e descreva sua ideia com clareza.',
          '**02 ·** A comunidade vota a favor ou contra nas sugestões publicadas.',
          '**03 ·** A equipe analisa e registra a decisão.',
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
          .setCustomId(BTN_SEND)
          .setLabel('Enviar Sugestão')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(BTN_MINE)
          .setLabel('Minhas Sugestões')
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
        '-# Um voto por membro. Proibido ofensas, flood, dados pessoais ou ideias repetidas.'
      )
    );
}

function buildSuggestionCard(item: SuggestionItem): ContainerBuilder {
  return new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `### Sugestão #${item.id} · ${item.title}`,
          item.description,
          `Autor: <@${item.authorId}> · Status: **${item.status}**`,
          `A favor: **${item.upVotes.length}** · Contra: **${item.downVotes.length}**`,
        ].join('\n')
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${BTN_VOTE_UP_PREFIX}${item.id}`)
          .setLabel(`A favor (${item.upVotes.length})`)
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`${BTN_VOTE_DOWN_PREFIX}${item.id}`)
          .setLabel(`Contra (${item.downVotes.length})`)
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`${BTN_ACCEPT_PREFIX}${item.id}`)
          .setLabel(item.status === 'Aceita' ? 'Sugestão Aceita' : 'Aceitar Sugestão')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(item.status === 'Aceita')
      )
    );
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
  const destination = join(directory, 'sugestao-banner.' + extension);
  writeFileSync(destination, bytes);
  return destination;
}

export async function handleSuggestionsPrefix(message: Message): Promise<boolean> {
  if (!message.guild) return false;
  const match = /^\.\s*sugest(?:ao|ão|oes|ões)(?:\s+(https?:\/\/\S+))?\s*$/i.exec(
    message.content.trim()
  );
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
    state.bannerAsset = existsSync('assets/sugestao-banner.png') ? 'assets/sugestao-banner.png' : undefined;
  }

  if (state.bannerAsset && existsSync(state.bannerAsset)) {
    const filename = basename(state.bannerAsset);
    files.push(new AttachmentBuilder(state.bannerAsset, { name: filename }));
    bannerSource = `attachment://${filename}`;
  } else if (state.bannerUrl) {
    bannerSource = state.bannerUrl;
  }

  const container = buildSuggestionsPanel(bannerSource);
  const sent = await (message.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  state.channelId = sent.channelId;
  state.messageId = sent.id;
  saveState(state);

  await message.reply({
    content: `✅ Painel de **Sugestão** enviado em <#${state.channelId}>.`,
    allowedMentions: { parse: [] },
  });

  return true;
}

export async function handleSuggestionsButton(
  interaction: ButtonInteraction
): Promise<boolean> {
  if (interaction.customId === BTN_SEND) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_SEND)
      .setTitle('Enviar Sugestão');

    const titleInput = new TextInputBuilder()
      .setCustomId(INPUT_TITLE)
      .setLabel('Título curto da sugestão')
      .setPlaceholder('Ex.: Canal de voz para eventos')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const descInput = new TextInputBuilder()
      .setCustomId(INPUT_DESC)
      .setLabel('Explique sua ideia')
      .setPlaceholder('Descreva o problema e como a sugestão ajuda')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(titleInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(descInput)
    );

    await interaction.showModal(modal);
    return true;
  }

  if (interaction.customId === BTN_MINE) {
    const mine = state.items.filter((it) => it.authorId === interaction.user.id);
    const body =
      mine.length > 0
        ? mine
            .slice(-5)
            .reverse()
            .map(
              (it) =>
                `**#${it.id} · ${it.title}** — **${it.status}** (${it.upVotes.length} a favor / ${it.downVotes.length} contra)`
            )
            .join('\n')
        : 'Você ainda não enviou nenhuma sugestão.';

    const replyContainer = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(['### Minhas Sugestões', body].join('\n'))
    );

    await interaction.reply({
      components: [replyContainer],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (interaction.customId.startsWith(BTN_ACCEPT_PREFIX)) {
    if (!isOwner(interaction.user.id)) {
      await interaction.reply({
        content: 'Apenas os donos podem aceitar sugestões.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const id = interaction.customId.slice(BTN_ACCEPT_PREFIX.length);
    const item = state.items.find((it) => it.id === id);
    if (!item) {
      await interaction.reply({
        content: 'Sugestão não encontrada.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    item.status = 'Aceita';
    saveState(state);

    await interaction.update({
      components: [buildSuggestionCard(item)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    return true;
  }

  const isUp = interaction.customId.startsWith(BTN_VOTE_UP_PREFIX);
  const isDown = interaction.customId.startsWith(BTN_VOTE_DOWN_PREFIX);
  if (isUp || isDown) {
    const id = interaction.customId.slice(
      isUp ? BTN_VOTE_UP_PREFIX.length : BTN_VOTE_DOWN_PREFIX.length
    );
    const item = state.items.find((it) => it.id === id);
    if (!item) {
      await interaction.reply({
        content: 'Sugestão não encontrada.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const uid = interaction.user.id;
    item.upVotes = item.upVotes.filter((x) => x !== uid);
    item.downVotes = item.downVotes.filter((x) => x !== uid);

    if (isUp) {
      item.upVotes.push(uid);
    } else {
      item.downVotes.push(uid);
    }

    saveState(state);

    await interaction.update({
      components: [buildSuggestionCard(item)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    return true;
  }

  return false;
}

export async function handleSuggestionsModal(
  interaction: ModalSubmitInteraction
): Promise<boolean> {
  if (interaction.customId !== MODAL_SEND) return false;

  const title = interaction.fields.getTextInputValue(INPUT_TITLE).trim();
  const description = interaction.fields.getTextInputValue(INPUT_DESC).trim();

  const item: SuggestionItem = {
    id: String(state.items.length + 1).padStart(3, '0'),
    authorId: interaction.user.id,
    title,
    description,
    status: 'Em análise',
    upVotes: [],
    downVotes: [],
    createdAt: new Date().toISOString(),
  };

  state.items.push(item);
  saveState(state);

  if (interaction.channel && 'send' in interaction.channel) {
    await (interaction.channel as TextChannel).send({
      components: [buildSuggestionCard(item)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
  }

  const confirmContainer = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        '### Sugestão registrada',
        `Protocolo: **#${item.id}** · **${item.title}**`,
        'Sua sugestão foi publicada para votação e análise da equipe.',
      ].join('\n')
    )
  );

  await interaction.reply({
    components: [confirmContainer],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  });

  return true;
}


export async function refreshSuggestionsPanel(client: import('discord.js').Client) {
  if (!client.isReady() || !state.channelId) return false;
  try {
    let guild: import('discord.js').Guild | undefined;
    let channel: TextChannel | null = null;
    for (const candidate of client.guilds.cache.values()) {
      const found = await candidate.channels.fetch(state.channelId, { force: true }).catch(() => null);
      if (found?.type === ChannelType.GuildText) { guild = candidate; channel = found; break; }
    }
    if (!guild || !channel) return false;
    const me = guild.members.me ?? await guild.members.fetchMe();
    if (!channel.permissionsFor(me)?.has([P.ViewChannel, P.SendMessages, P.ReadMessageHistory])) return false;
    let old = state.messageId ? await channel.messages.fetch(state.messageId).catch(error => {
      if (error && typeof error === 'object' && 'code' in error && Number(error.code) === 10008) return null;
      throw error;
    }) : null;
    if (!state.messageId) {
      const recent = await channel.messages.fetch({ limit: 100 });
      old = recent.find(message => message.author.id === client.user?.id && JSON.stringify(message.components).includes('suggestions:btn:send')) ?? null;
    }
    if (old && old.author.id !== client.user?.id) return false;
    const files: AttachmentBuilder[] = [];
    let banner = state.bannerUrl;
    if (state.bannerAsset && existsSync(state.bannerAsset)) {
      const filename = basename(state.bannerAsset);
      files.push(new AttachmentBuilder(state.bannerAsset, { name: filename }));
      banner = 'attachment://' + filename;
    }
    if (files.length && !channel.permissionsFor(me)?.has(P.AttachFiles)) return false;
    const payload = { components: [buildSuggestionsPanel(banner)], files, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
    const posted = old ? await old.edit({ ...payload, attachments: [] }) : await channel.send(payload);
    state.messageId = posted.id;
    state.channelId = posted.channelId;
    saveState(state);
    return true;
  } catch (error) {
    console.warn('[Auto-Recovery] Painel de sugestões indisponível: ' + (error instanceof Error ? error.name : 'falha'));
    return false;
  }
}
