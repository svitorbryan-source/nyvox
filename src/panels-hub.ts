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
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextChannel,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { microbitPanel } from './microbit.ts';
import { automationPanel } from './automation.ts';
import { cloudPanel } from './cloud.ts';
import { serverPanelPayload } from './server-tools.ts';
import { ownerFor } from './owners.ts';
import { extensionFinderInteraction, EXTENSION_FINDER_BUTTON_ID, extensionFinderPanel } from './extension-finder.ts';

const STATE_FILE =
  process.env.PANELS_HUB_STATE_PATH?.trim() || './data/panels-hub-state.json';

const HUB_DATA_FILE = resolve(process.cwd(), 'data', 'vexora-hub.json');



export const HUB_BTN_IDS = {
  mediaStudio: 'panels_hub:btn:media_studio',
  cloud: 'panels_hub:btn:cloud',
  microbit: 'panels_hub:btn:microbit',
  automation: 'panels_hub:btn:automation',
  createServer: 'panels_hub:btn:create_server',
  extensions: EXTENSION_FINDER_BUTTON_ID,
} as const;

const MEDIA_BTN_IDS = {
  videoEditor: 'media_studio:btn:video_editor',
  imageEditor: 'media_studio:btn:image_editor',
  prompt: 'media_studio:btn:prompt',
  qr: 'media_studio:btn:qr',
} as const;

const MODAL_IDS = {
  videoEditor: 'media_studio:modal:video_editor',
  imageEditor: 'media_studio:modal:image_editor',
  prompt: 'media_studio:modal:prompt',
  qr: 'media_studio:modal:qr',
} as const;

interface PanelsHubState {
  channelId: string | null;
  messageId?: string | null;
  bannerAsset?: string;
  bannerUrl?: string;
}

interface TempQrRecord {
  id: string;
  payload: string;
  expiresAt: number;
}

interface HubStoreData {
  tempQrs: Record<string, TempQrRecord>;
}

function isOwner(userId: string): boolean {
  return Boolean(ownerFor(userId));
}

function loadState(): PanelsHubState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(
        readFileSync(STATE_FILE, 'utf8')
      ) as Partial<PanelsHubState>;
      return {
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
        messageId: typeof parsed.messageId === 'string' ? parsed.messageId : null,
        bannerAsset: undefined,
        bannerUrl:
          typeof parsed.bannerUrl === 'string' && /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\//i.test(parsed.bannerUrl) ? parsed.bannerUrl : undefined,
      };
    }
  } catch (err) {
    console.error('[Painéis] Falha ao carregar estado:', err);
  }
  return {
    channelId: null,
    messageId: null,
    bannerAsset: undefined,
    bannerUrl: undefined,
  };
}

function saveState(state: PanelsHubState): void {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[Painéis] Falha ao salvar estado:', err);
  }
}

function loadHubData(): HubStoreData {
  try {
    if (existsSync(HUB_DATA_FILE)) {
      const raw = JSON.parse(
        readFileSync(HUB_DATA_FILE, 'utf8')
      ) as Partial<HubStoreData>;
      return {
        tempQrs: raw.tempQrs ?? {},
      };
    }
  } catch (err) {
    console.error('[Painéis] Falha ao carregar dados do hub:', err);
  }
  return { tempQrs: {} };
}

function saveHubData(data: HubStoreData): void {
  try {
    mkdirSync(dirname(HUB_DATA_FILE), { recursive: true });
    writeFileSync(HUB_DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('[Painéis] Falha ao salvar dados do hub:', err);
  }
}

function normalizeHex(input: string, fallback: string): string {
  const cleaned = input.trim();
  if (/^#?[0-9A-Fa-f]{6}$/.test(cleaned)) {
    return cleaned.startsWith('#')
      ? cleaned.toUpperCase()
      : `#${cleaned.toUpperCase()}`;
  }
  return fallback;
}

async function generateQrPngBuffer(opts: {
  content: string;
  darkColor: string;
  lightColor: string;
  ttlMinutes?: number;
}): Promise<{ buffer: Buffer; expiresAt?: number }> {
  let encodedValue = opts.content.trim();
  let expiresAt: number | undefined;

  if (typeof opts.ttlMinutes === 'number') {
    const minutes = Math.max(1, Math.min(1440, opts.ttlMinutes));
    expiresAt = Date.now() + minutes * 60_000;
    const id = randomUUID().slice(0, 8);
    const store = loadHubData();
    store.tempQrs[id] = {
      id,
      payload: encodedValue,
      expiresAt,
    };
    saveHubData(store);
    encodedValue = `QR-TEMP:${id}|EXP:${new Date(expiresAt).toISOString()}|DATA:${encodedValue}`;
  }

  const buffer = await QRCode.toBuffer(encodedValue, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 512,
    color: {
      dark: opts.darkColor,
      light: opts.lightColor,
    },
  });

  return { buffer, expiresAt };
}

let state: PanelsHubState = loadState();

export function buildPanelsHub(bannerUrl?: string): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(0xb91c1c);

  if (bannerUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('Painéis do Nyvox')
      )
    );
  }

  return container
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '## 🎄 Painéis de Natal',
          '❄️ Central de acesso aos painéis e ferramentas do Nyvox. 🎁',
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
          '### 🎅 Painéis disponíveis',
          '**1. Microbit ·** Ferramentas e projetos para micro:bit.',
          '**2. Criar Servidor ·** Monte servidores Discord com modelos prontos ou personalização manual, sem IA.',
          '**3. Automation Builder ·** Criação e gerenciamento de automações.',
          '**4. Extension Finder ·** Pesquise extensões públicas no GitHub com triagem básica de segurança.'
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
          .setCustomId(HUB_BTN_IDS.microbit)
          .setLabel('🎄 Microbit')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(HUB_BTN_IDS.createServer)
          .setLabel('🎁 Criar Servidor')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(HUB_BTN_IDS.automation)
          .setLabel('❄️ Automation Builder')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(HUB_BTN_IDS.extensions)
          .setLabel('🔎 Extension Finder')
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
        '-# 🎄 Painéis oficiais do Nyvox • Edição de Natal ❄️ Selecione uma opção abaixo para abrir a ferramenta.'
      )
    );
}

function buildMediaStudioMenu(): ContainerBuilder {
  return new ContainerBuilder().setAccentColor(0xb91c1c)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '### Media Studio',
          'Escolha uma ferramenta para iniciar:',
          '**Editor de Vídeo ·** Estruture roteiro, cortes, formato e especificações de vídeo.',
          '**Editor de Imagem ·** Estruture composição, dimensões, estilo e ajustes de imagem.',
          '**Gerar Prompt ·** Monte prompts estruturados por tema e contexto.',
          '**QR Code ·** Gere QR Codes em PNG personalizados.',
        ].join('\n')
      )
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(MEDIA_BTN_IDS.videoEditor)
          .setLabel('Editor de Vídeo')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(MEDIA_BTN_IDS.imageEditor)
          .setLabel('Editor de Imagem')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(MEDIA_BTN_IDS.prompt)
          .setLabel('Gerar Prompt')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(MEDIA_BTN_IDS.qr)
          .setLabel('QR Code')
          .setStyle(ButtonStyle.Success)
      )
    );
}

function isImageAttachment(url: string, contentType: string | null): boolean {
  if (contentType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url);
}

export async function handlePanelsHubPrefix(message: Message): Promise<boolean> {
  if (!message.guild) return false;
  const match = /^\.\s*pain(?:el|eis|éis)\s*$/i.exec(
    message.content.trim()
  );
  if (!match) return false;

  if (!isOwner(message.author.id)) return true;
  if (!message.channel.isTextBased() || !('send' in message.channel)) return true;

  const attachedImage = message.attachments.find((att) =>
    isImageAttachment(att.url, att.contentType)
  );
  state.bannerUrl = undefined;
  const files: AttachmentBuilder[] = [];
  let bannerSource: string | undefined;

  if (attachedImage) {
    const extMatch = /\.(png|jpe?g|webp|gif)/i.exec(
      attachedImage.name || attachedImage.url
    );
    const filename = `paineis-banner.${extMatch ? extMatch[1].toLowerCase() : 'png'}`;
    files.push(new AttachmentBuilder(attachedImage.url, { name: filename }));
    bannerSource = `attachment://${filename}`;
  }

  const container = buildPanelsHub(bannerSource);
  const sent = await (message.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  state.channelId = sent.channelId;
  state.messageId = sent.id;
  state.bannerUrl = attachedImage?.url;
  state.bannerAsset = undefined;
  saveState(state);

  await message.reply({
    content: `✅ Painel de **Painéis** enviado em <#${state.channelId}>.`,
    allowedMentions: { parse: [] },
  });

  return true;
}

export async function handlePanelsHubButton(
  interaction: ButtonInteraction
): Promise<boolean> {
  const { customId } = interaction;
  if (customId === HUB_BTN_IDS.extensions || customId === 'panels_hub:extensions:search') return extensionFinderInteraction(interaction);
  if (!isOwner(interaction.user.id)) {
    await interaction.reply({ content: 'Este painel é exclusivo do proprietário do Nyvox.', flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return true;
  }
  const attach =
    interaction.appPermissions?.has(PermissionFlagsBits.AttachFiles) ?? false;

  if (customId === HUB_BTN_IDS.mediaStudio) {
    await interaction.reply({
      components: [buildMediaStudioMenu()],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === HUB_BTN_IDS.microbit) {
    await interaction.reply({
      ...microbitPanel(attach),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === HUB_BTN_IDS.automation) {
    await interaction.reply({
      ...automationPanel(attach),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === HUB_BTN_IDS.cloud) {
    await interaction.reply({
      ...cloudPanel(attach),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === HUB_BTN_IDS.createServer) {
    await interaction.reply({
      ...serverPanelPayload(attach),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === MEDIA_BTN_IDS.videoEditor) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_IDS.videoEditor)
      .setTitle('Media Studio • Editor de Vídeo');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('video_title')
          .setLabel('Título ou projeto de vídeo')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(120)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('video_specs')
          .setLabel('Formato, duração e instruções de edição')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1500)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (customId === MEDIA_BTN_IDS.imageEditor) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_IDS.imageEditor)
      .setTitle('Media Studio • Editor de Imagem');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('image_title')
          .setLabel('Título ou peça visual')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(120)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('image_specs')
          .setLabel('Resolução, composição e instruções')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1500)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (customId === MEDIA_BTN_IDS.prompt) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_IDS.prompt)
      .setTitle('Media Studio • Gerar Prompt');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prompt_tema')
          .setLabel('Tema')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(120)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prompt_contexto')
          .setLabel('Contexto e objetivo')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1500)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (customId === MEDIA_BTN_IDS.qr) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_IDS.qr)
      .setTitle('Media Studio • QR Code');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('qr_content')
          .setLabel('Link ou texto')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1000)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('qr_colors')
          .setLabel('Cores Hex (QR, Fundo) - opcional')
          .setPlaceholder('#000000, #FFFFFF')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(25)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('qr_ttl')
          .setLabel('Validade em minutos (opcional, 1 a 1440)')
          .setPlaceholder('Deixe vazio para permanente')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(4)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  return false;
}

export async function handlePanelsHubModal(
  interaction: ModalSubmitInteraction
): Promise<boolean> {
  const { customId } = interaction;
  if (customId === 'panels_hub:extensions:modal') return extensionFinderInteraction(interaction);

  if (customId === MODAL_IDS.videoEditor) {
    const titulo = interaction.fields.getTextInputValue('video_title').trim();
    const specs = interaction.fields.getTextInputValue('video_specs').trim();

    const briefing = [
      `### Editor de Vídeo • ${titulo}`,
      `**Especificações e roteiro:**\n${specs}`,
    ].join('\n\n');

    const container = new ContainerBuilder().setAccentColor(0xb91c1c).addTextDisplayComponents(
      new TextDisplayBuilder().setContent(briefing)
    );

    await interaction.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === MODAL_IDS.imageEditor) {
    const titulo = interaction.fields.getTextInputValue('image_title').trim();
    const specs = interaction.fields.getTextInputValue('image_specs').trim();

    const briefing = [
      `### Editor de Imagem • ${titulo}`,
      `**Composição e ajustes:**\n${specs}`,
    ].join('\n\n');

    const container = new ContainerBuilder().setAccentColor(0xb91c1c).addTextDisplayComponents(
      new TextDisplayBuilder().setContent(briefing)
    );

    await interaction.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === MODAL_IDS.prompt) {
    const tema = interaction.fields.getTextInputValue('prompt_tema').trim();
    const contexto = interaction.fields.getTextInputValue('prompt_contexto').trim();

    const promptText = [
      `Atue como especialista em **${tema}**.`,
      `Contexto e objetivo: ${contexto}.`,
      'Responda de forma clara, estruturada, com exemplos práticos, boas práticas e tratamento de erros.',
    ].join('\n\n');

    const container = new ContainerBuilder().setAccentColor(0xb91c1c).addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `### Prompt Gerado\n**Tema:** ${tema}\n\n\`\`\`text\n${promptText}\n\`\`\``
      )
    );

    await interaction.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === MODAL_IDS.qr) {
    await interaction.deferReply({
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });

    const content = interaction.fields.getTextInputValue('qr_content').trim();
    const colorsRaw = interaction.fields.getTextInputValue('qr_colors').trim();
    const ttlRaw = interaction.fields.getTextInputValue('qr_ttl').trim();

    const [darkRaw, lightRaw] = colorsRaw.split(',').map((s) => s.trim());
    const darkColor = normalizeHex(darkRaw || '', '#000000');
    const lightColor = normalizeHex(lightRaw || '', '#FFFFFF');

    const parsedTtl = ttlRaw ? Number.parseInt(ttlRaw, 10) : undefined;
    const ttlMinutes =
      typeof parsedTtl === 'number' && Number.isFinite(parsedTtl)
        ? parsedTtl
        : undefined;

    const { buffer, expiresAt } = await generateQrPngBuffer({
      content,
      darkColor,
      lightColor,
      ttlMinutes,
    });

    const fileName = 'qrcode.png';
    const file = new AttachmentBuilder(buffer, { name: fileName });

    const details = [
      '### QR Code Gerado',
      `**Cores:** \`${darkColor}\` / \`${lightColor}\``,
      expiresAt
        ? `**Validade:** ${Math.max(1, Math.min(1440, ttlMinutes ?? 15))} min (expira em \`${new Date(expiresAt).toISOString()}\`)`
        : '**Tipo:** padrão',
    ].join('\n');

    const container = new ContainerBuilder().setAccentColor(0xb91c1c)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(details))
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder().setURL(`attachment://${fileName}`)
        )
      );

    await interaction.editReply({
      components: [container],
      files: [file],
    });
    return true;
  }

  return false;
}


export async function refreshPanelsHub(client: import('discord.js').Client) {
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
      old = recent.find(message => message.author.id === client.user?.id && JSON.stringify(message.components).includes('panels_hub:btn:media_studio')) ?? null;
    }
    if (old && old.author.id !== client.user?.id) return false;
    const files: AttachmentBuilder[] = [];
    let banner = state.bannerUrl;
    if (state.bannerAsset && existsSync(state.bannerAsset)) {
      const filename = 'paineis-banner.png';
      files.push(new AttachmentBuilder(state.bannerAsset, { name: filename }));
      banner = 'attachment://' + filename;
    }
    if (files.length && !channel.permissionsFor(me)?.has(P.AttachFiles)) return false;
    const payload = { components: [buildPanelsHub(banner)], files, flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] } };
    const posted = old ? await old.edit({ ...payload, attachments: [] }) : await channel.send(payload);
    state.messageId = posted.id;
    state.channelId = posted.channelId;
    saveState(state);
    return true;
  } catch (error) {
    console.warn('[Auto-Recovery] Central de painéis indisponível: ' + (error instanceof Error ? error.name : 'falha'));
    return false;
  }
}
