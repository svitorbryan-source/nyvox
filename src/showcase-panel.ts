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
  process.env.SHOWCASE_STATE_PATH?.trim() || './data/showcase-state.json';

const OWNER_IDS = new Set([
  '1470421990744784978',
  '808786374294896691',
  '1339727259300397178',
]);

const BTN_PUBLISH = 'showcase:btn:publish';
const BTN_MINE = 'showcase:btn:mine';
const MODAL_PUBLISH = 'showcase:modal:publish';
const INPUT_NAME = 'showcase:input:name';
const INPUT_DESC = 'showcase:input:desc';
const INPUT_LINK = 'showcase:input:link';

interface ShowcaseItem {
  id: string;
  authorId: string;
  name: string;
  description: string;
  link: string;
  createdAt: string;
}

interface ShowcaseState {
  channelId: string | null;
  messageId?: string | null;
  bannerAsset?: string;
  bannerUrl?: string;
  items: ShowcaseItem[];
}

function isOwner(userId: string): boolean {
  return OWNER_IDS.has(userId);
}

function loadState(): ShowcaseState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(
        readFileSync(STATE_FILE, 'utf8')
      ) as Partial<ShowcaseState>;
      return {
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
        messageId: typeof parsed.messageId === 'string' ? parsed.messageId : null,
        bannerAsset: typeof parsed.bannerAsset === 'string' ? parsed.bannerAsset : undefined,
        bannerUrl: typeof parsed.bannerUrl === 'string' ? parsed.bannerUrl : undefined,
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
    }
  } catch (err) {
    console.error('[Showcase] Falha ao carregar estado:', err);
  }
  return {
    channelId: null,
    messageId: null,
    bannerAsset: undefined,
    bannerUrl: undefined,
    items: [],
  };
}

function saveState(state: ShowcaseState): void {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[Showcase] Falha ao salvar estado:', err);
  }
}

let state: ShowcaseState = loadState();

export function restoreShowcasePanelLocation(channelId: string, messageId: string): boolean {
  if (state.channelId || !/^\d{17,20}$/.test(channelId) || !/^\d{17,20}$/.test(messageId)) return false;
  state.channelId = channelId;
  state.messageId = messageId;
  saveState(state);
  return state.channelId === channelId && state.messageId === messageId;
}

export function buildShowcasePanel(bannerUrl?: string): ContainerBuilder {
  const container = new ContainerBuilder();

  if (bannerUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('Showcase da Comunidade')
      )
    );
  }

  return container
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '## Showcase',
          'Divulgue projetos reais criados pela comunidade com descrição objetiva e link válido.',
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
          '**01 ·** Clique em **Divulgar Projeto** e preencha nome, resumo e link.',
          '**02 ·** A publicação sai no canal com autor e link direto.',
          '**03 ·** Consulte o que você já enviou em **Meus Projetos**.',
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
          .setCustomId(BTN_PUBLISH)
          .setLabel('Divulgar Projeto')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(BTN_MINE)
          .setLabel('Meus Projetos')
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
        '-# Apenas projetos próprios e reais. Proibido spam, links maliciosos ou divulgação repetida.'
      )
    );
}

function buildShowcaseCard(item: ShowcaseItem): ContainerBuilder {
  return new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        `### #${item.id} · ${item.name}`,
        item.description,
        `Link: ${item.link}`,
        `Autor: <@${item.authorId}>`,
      ].join('\n')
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
  const destination = join(directory, 'showcase-banner.' + extension);
  writeFileSync(destination, bytes);
  return destination;
}

export async function handleShowcasePrefix(message: Message): Promise<boolean> {
  if (!message.guild) return false;
  const match = /^\.\s*showcase(?:\s+(https?:\/\/\S+))?\s*$/i.exec(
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
    state.bannerAsset = existsSync('assets/showcase-banner.png') ? 'assets/showcase-banner.png' : undefined;
  }

  if (state.bannerAsset && existsSync(state.bannerAsset)) {
    const filename = basename(state.bannerAsset);
    files.push(new AttachmentBuilder(state.bannerAsset, { name: filename }));
    bannerSource = `attachment://${filename}`;
  } else if (state.bannerUrl) {
    bannerSource = state.bannerUrl;
  }

  const container = buildShowcasePanel(bannerSource);
  const sent = await (message.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  state.channelId = sent.channelId;
  state.messageId = sent.id;
  saveState(state);

  await message.reply({
    content: `✅ Painel de **Showcase** enviado em <#${state.channelId}>.`,
    allowedMentions: { parse: [] },
  });

  return true;
}

export async function handleShowcaseButton(
  interaction: ButtonInteraction
): Promise<boolean> {
  if (interaction.customId === BTN_PUBLISH) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_PUBLISH)
      .setTitle('Divulgar Projeto');

    const nameInput = new TextInputBuilder()
      .setCustomId(INPUT_NAME)
      .setLabel('Nome do projeto')
      .setPlaceholder('Ex.: Nome do bot, site ou ferramenta')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const descInput = new TextInputBuilder()
      .setCustomId(INPUT_DESC)
      .setLabel('Descrição do projeto')
      .setPlaceholder('O que ele faz e qual o status atual')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true);

    const linkInput = new TextInputBuilder()
      .setCustomId(INPUT_LINK)
      .setLabel('Link do projeto')
      .setPlaceholder('https://...')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(descInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(linkInput)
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
            .map((it) => `**#${it.id} · ${it.name}** — ${it.link}`)
            .join('\n')
        : 'Você ainda não divulgou nenhum projeto.';

    const replyContainer = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(['### Meus Projetos', body].join('\n'))
    );

    await interaction.reply({
      components: [replyContainer],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  return false;
}

export async function handleShowcaseModal(
  interaction: ModalSubmitInteraction
): Promise<boolean> {
  if (interaction.customId !== MODAL_PUBLISH) return false;

  const name = interaction.fields.getTextInputValue(INPUT_NAME).trim();
  const description = interaction.fields.getTextInputValue(INPUT_DESC).trim();
  const link = interaction.fields.getTextInputValue(INPUT_LINK).trim();

  const item: ShowcaseItem = {
    id: String(state.items.length + 1).padStart(3, '0'),
    authorId: interaction.user.id,
    name,
    description,
    link,
    createdAt: new Date().toISOString(),
  };

  state.items.push(item);
  saveState(state);

  if (interaction.channel && 'send' in interaction.channel) {
    await (interaction.channel as TextChannel).send({
      components: [buildShowcaseCard(item)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
  }

  const confirmContainer = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        '### Projeto publicado',
        `Registro: **#${item.id} · ${item.name}**`,
        'Seu projeto foi divulgado no canal.',
      ].join('\n')
    )
  );

  await interaction.reply({
    components: [confirmContainer],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  });

  return true;
}


export async function refreshShowcasePanel(client: import('discord.js').Client) {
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
      old = recent.find(message => message.author.id === client.user?.id && JSON.stringify(message.components).includes('showcase:btn:publish')) ?? null;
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
    const payload = { components: [buildShowcasePanel(banner)], files, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
    const posted = old ? await old.edit({ ...payload, attachments: [] }) : await channel.send(payload);
    state.messageId = posted.id;
    state.channelId = posted.channelId;
    saveState(state);
    return true;
  } catch (error) {
    console.warn('[Auto-Recovery] Painel de showcase indisponível: ' + (error instanceof Error ? error.name : 'falha'));
    return false;
  }
}
