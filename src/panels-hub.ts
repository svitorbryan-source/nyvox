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
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { microbitPanel } from './microbit';

const STATE_FILE =
  process.env.PANELS_HUB_STATE_PATH?.trim() || './data/panels-hub-state.json';

const HUB_DATA_FILE = resolve(process.cwd(), 'data', 'vexora-hub.json');

const OWNER_IDS = new Set([
  '1470421990744784978',
  '808786374294896691',
  '1339727259300397178',
]);

const BTN_STATUS = 'panels_hub:btn:status';
const BTN_PROMPT = 'panels_hub:btn:prompt';
const BTN_MICROBIT = 'panels_hub:btn:microbit';
const BTN_QR = 'panels_hub:btn:qr';
const BTN_PROFILE = 'panels_hub:btn:profile';

const QR_BTN_TEXT = 'qr_studio:btn:text';
const QR_BTN_WIFI = 'qr_studio:btn:wifi';
const QR_BTN_TEMP = 'qr_studio:btn:temp';

const PROFILE_BTN_EDIT = 'profile_card:btn:edit';
const PROFILE_BTN_PNG = 'profile_card:btn:png';
const PROFILE_BTN_FAV = 'profile_card:btn:fav';

const MODAL_PROMPT = 'panels_hub:modal:prompt';
const MODAL_QR_TEXT = 'qr_studio:modal:text';
const MODAL_QR_WIFI = 'qr_studio:modal:wifi';
const MODAL_QR_TEMP = 'qr_studio:modal:temp';
const MODAL_PROFILE_EDIT = 'profile_card:modal:edit';
const MODAL_PROFILE_FAV = 'profile_card:modal:fav';

interface PanelsHubState {
  channelId: string | null;
  bannerUrl?: string;
}

export interface UserProfileData {
  bio: string;
  statusText: string;
  accentHex: string;
  bgHex: string;
  bannerUrl: string;
  customAvatarUrl: string;
  favorites: string[];
  badges: string[];
  messagesCount: number;
  updatedAt: string;
}

interface TempQrRecord {
  id: string;
  payload: string;
  expiresAt: number;
}

interface HubStoreData {
  profiles: Record<string, UserProfileData>;
  tempQrs: Record<string, TempQrRecord>;
}

function isOwner(userId: string): boolean {
  return OWNER_IDS.has(userId);
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function loadState(): PanelsHubState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(
        readFileSync(STATE_FILE, 'utf8')
      ) as Partial<PanelsHubState>;
      return {
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
        bannerUrl:
          typeof parsed.bannerUrl === 'string' ? parsed.bannerUrl : undefined,
      };
    }
  } catch (err) {
    console.error('[Painéis] Falha ao carregar estado:', err);
  }
  return {
    channelId: null,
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
        profiles: raw.profiles ?? {},
        tempQrs: raw.tempQrs ?? {},
      };
    }
  } catch (err) {
    console.error('[Painéis] Falha ao carregar dados do hub:', err);
  }
  return { profiles: {}, tempQrs: {} };
}

function saveHubData(data: HubStoreData): void {
  try {
    mkdirSync(dirname(HUB_DATA_FILE), { recursive: true });
    writeFileSync(HUB_DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('[Painéis] Falha ao salvar dados do hub:', err);
  }
}

export function getOrCreateProfile(userId: string): UserProfileData {
  const store = loadHubData();
  if (!store.profiles[userId]) {
    store.profiles[userId] = {
      bio: '',
      statusText: '',
      accentHex: '#5865F2',
      bgHex: '#111214',
      bannerUrl: '',
      customAvatarUrl: '',
      favorites: [],
      badges: [],
      messagesCount: 0,
      updatedAt: new Date().toISOString(),
    };
    saveHubData(store);
  }
  return store.profiles[userId];
}

export function incrementUserMessageCount(userId: string): void {
  const store = loadHubData();
  const profile = getOrCreateProfile(userId);
  profile.messagesCount += 1;
  store.profiles[userId] = profile;
  saveHubData(store);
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

function escapeWifiField(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

async function generateQrPngBuffer(opts: {
  mode: 'text' | 'wifi' | 'temp';
  content: string;
  wifiSsid?: string;
  wifiPassword?: string;
  wifiSecurity?: 'WPA' | 'WEP' | 'nopass';
  darkColor: string;
  lightColor: string;
  ttlMinutes?: number;
}): Promise<{ buffer: Buffer; expiresAt?: number }> {
  let encodedValue = opts.content.trim();
  let expiresAt: number | undefined;

  if (opts.mode === 'wifi') {
    const ssid = escapeWifiField((opts.wifiSsid ?? '').trim());
    const pass = escapeWifiField((opts.wifiPassword ?? '').trim());
    const sec = opts.wifiSecurity ?? 'WPA';
    encodedValue = `WIFI:T:${sec};S:${ssid};P:${pass};;`;
  } else if (opts.mode === 'temp') {
    const minutes = Math.max(1, Math.min(1440, opts.ttlMinutes ?? 15));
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

async function renderProfileCardPng(
  user: ButtonInteraction['user'] | ModalSubmitInteraction['user'],
  profile: UserProfileData,
  guildMemberCount?: number
): Promise<Buffer> {
  const width = 900;
  const height = 340;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = profile.bgHex || '#111214';
  ctx.fillRect(0, 0, width, height);

  if (profile.bannerUrl && isSafeHttpUrl(profile.bannerUrl)) {
    try {
      const bannerImg = await loadImage(profile.bannerUrl);
      ctx.drawImage(bannerImg, 0, 0, width, 110);
    } catch {
      ctx.fillStyle = profile.accentHex || '#5865F2';
      ctx.fillRect(0, 0, width, 110);
    }
  } else {
    ctx.fillStyle = profile.accentHex || '#5865F2';
    ctx.fillRect(0, 0, width, 110);
  }

  ctx.fillStyle = 'rgba(17, 18, 20, 0.88)';
  ctx.fillRect(0, 110, width, height - 110);

  const defaultAvatar = user.displayAvatarURL({ extension: 'png', size: 256 });
  const avatarSrc =
    profile.customAvatarUrl && isSafeHttpUrl(profile.customAvatarUrl)
      ? profile.customAvatarUrl
      : defaultAvatar;

  const avatarSize = 128;
  const avatarX = 36;
  const avatarY = 58;

  ctx.save();
  ctx.beginPath();
  ctx.arc(
    avatarX + avatarSize / 2,
    avatarY + avatarSize / 2,
    avatarSize / 2,
    0,
    Math.PI * 2
  );
  ctx.closePath();
  ctx.clip();

  try {
    const avatarImg = await loadImage(avatarSrc);
    ctx.drawImage(avatarImg, avatarX, avatarY, avatarSize, avatarSize);
  } catch {
    ctx.fillStyle = '#2B2D31';
    ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);
  }
  ctx.restore();

  ctx.strokeStyle = profile.accentHex || '#5865F2';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(
    avatarX + avatarSize / 2,
    avatarY + avatarSize / 2,
    avatarSize / 2,
    0,
    Math.PI * 2
  );
  ctx.stroke();

  const textX = avatarX + avatarSize + 28;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px Sans';
  ctx.fillText(user.globalName ?? user.username, textX, 152);

  ctx.fillStyle = '#B5BAC1';
  ctx.font = '16px Sans';
  ctx.fillText(
    profile.statusText ? `Status: ${profile.statusText}` : 'Status: não definido',
    textX,
    182
  );

  ctx.fillStyle = '#DBDEE1';
  ctx.font = '16px Sans';
  ctx.fillText(
    profile.bio ? profile.bio.slice(0, 95) : 'Bio não configurada.',
    textX,
    214
  );

  ctx.fillStyle = '#949BA4';
  ctx.font = '15px Sans';
  const badgesText =
    profile.badges.length > 0 ? profile.badges.join(', ') : 'nenhum';
  const statsLine = `Mensagens registradas: ${profile.messagesCount}  |  Favoritos: ${profile.favorites.length}  |  Emblemas: ${badgesText}`;
  ctx.fillText(statsLine.slice(0, 105), 36, 268);

  if (typeof guildMemberCount === 'number') {
    ctx.fillStyle = '#72767D';
    ctx.font = '14px Sans';
    ctx.fillText(`Vexora • Membros no servidor: ${guildMemberCount}`, 36, 302);
  }

  return canvas.toBuffer('image/png');
}

let state: PanelsHubState = loadState();

export function buildPanelsHub(bannerUrl?: string): ContainerBuilder {
  const container = new ContainerBuilder();

  if (bannerUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('Painéis do Servidor')
      )
    );
  }

  return container
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '## Painéis',
          'Central de acesso aos painéis oficiais do servidor em Components V2.',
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
          '### Painéis disponíveis',
          '**Eventos ·** Pedir eventos, consultar pedidos e ver eventos ativos.',
          '**Sugestões ·** Enviar sugestões, votar e acompanhar status.',
          '**Showcase ·** Divulgar projetos da comunidade.',
          '**Gerar Prompt ·** Montar prompts estruturados por tema e contexto.',
          '**micro:bit ·** Abrir o painel do micro:bit.',
          '**QR Code Studio ·** Criar QR Codes em PNG (link/texto, Wi-Fi, cores e temporário).',
          '**Profile Card ·** Editar perfil na Vexora, favoritos e exportar cartão PNG.',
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
          .setCustomId(BTN_STATUS)
          .setLabel('Canais Configurados')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(BTN_PROMPT)
          .setLabel('Gerar Prompt')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(BTN_MICROBIT)
          .setLabel('micro:bit')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(BTN_QR)
          .setLabel('QR Code Studio')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(BTN_PROFILE)
          .setLabel('Profile Card')
          .setStyle(ButtonStyle.Success)
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '-# Painéis oficiais do Nyvox. Use os botões ou canais correspondentes do servidor.'
      )
    );
}

function isImageAttachment(url: string, contentType: string | null): boolean {
  if (contentType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url);
}

export async function handlePanelsHubPrefix(message: Message): Promise<boolean> {
  if (!message.guild) return false;
  const match = /^\.\s*pain(?:eis|éis)(?:\s+(https?:\/\/\S+))?\s*$/i.exec(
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
    const extMatch = /\.(png|jpe?g|webp|gif)/i.exec(
      attachedImage.name || attachedImage.url
    );
    const filename = `paineis-banner.${extMatch ? extMatch[1].toLowerCase() : 'png'}`;
    files.push(new AttachmentBuilder(attachedImage.url, { name: filename }));
    bannerSource = `attachment://${filename}`;
  } else if (customUrl) {
    bannerSource = customUrl;
  } else if (existsSync('assets/paineis-banner.png')) {
    files.push(
      new AttachmentBuilder('assets/paineis-banner.png', {
        name: 'paineis-banner.png',
      })
    );
    bannerSource = 'attachment://paineis-banner.png';
  } else if (state.bannerUrl) {
    bannerSource = state.bannerUrl;
  }

  const container = buildPanelsHub(bannerSource);
  const sent = await (message.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  state.channelId = sent.channelId;
  state.bannerUrl = bannerSource?.startsWith('attachment://')
    ? undefined
    : bannerSource;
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

  if (customId === BTN_STATUS) {
    const readChannelId = (filePath: string): string | null => {
      try {
        if (!existsSync(filePath)) return null;
        const raw = JSON.parse(readFileSync(filePath, 'utf8')) as {
          channelId?: unknown;
        };
        return typeof raw.channelId === 'string' ? raw.channelId : null;
      } catch {
        return null;
      }
    };

    const fmt = (id: string | null) => (id ? `<#${id}>` : 'Não configurado');

    const eventsCh = fmt(
      readChannelId(
        process.env.EVENTS_STATE_PATH?.trim() || './data/events-state.json'
      )
    );
    const suggestionsCh = fmt(
      readChannelId(
        process.env.SUGGESTIONS_STATE_PATH?.trim() ||
          './data/suggestions-state.json'
      )
    );
    const showcaseCh = fmt(
      readChannelId(
        process.env.SHOWCASE_STATE_PATH?.trim() || './data/showcase-state.json'
      )
    );

    const info = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '### Canais Configurados',
          `Eventos: **${eventsCh}**`,
          `Sugestões: **${suggestionsCh}**`,
          `Showcase: **${showcaseCh}**`,
        ].join('\n')
      )
    );

    await interaction.reply({
      components: [info],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });

    return true;
  }

  if (customId === BTN_PROMPT) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_PROMPT)
      .setTitle('Gerar Prompt');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prompt_tema')
          .setLabel('Tema')
          .setPlaceholder('Ex.: Script de Roblox')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(120)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prompt_contexto')
          .setLabel('Contexto')
          .setPlaceholder('Ex.: Sistema de dash em Luau sem erros no servidor')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1500)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (customId === BTN_MICROBIT) {
    const attach =
      interaction.appPermissions?.has(PermissionFlagsBits.AttachFiles) ?? false;
    const existingPanel = microbitPanel(attach);
    await interaction.reply({
      ...existingPanel,
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === BTN_QR) {
    const qrMenu = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          '### QR Code Studio\nEscolha o tipo de QR Code para gerar o arquivo **PNG**.'
        )
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(QR_BTN_TEXT)
            .setLabel('Link / Texto')
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId(QR_BTN_WIFI)
            .setLabel('Wi-Fi')
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder()
            .setCustomId(QR_BTN_TEMP)
            .setLabel('QR Temporário')
            .setStyle(ButtonStyle.Secondary)
        )
      );

    await interaction.reply({
      components: [qrMenu],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === QR_BTN_TEXT) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_QR_TEXT)
      .setTitle('QR Code Studio • Link / Texto');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('qr_content')
          .setLabel('Link ou Texto')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1000)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('qr_dark')
          .setLabel('Cor do QR (Hex opcional)')
          .setPlaceholder('#000000')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(10)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('qr_light')
          .setLabel('Cor do Fundo (Hex opcional)')
          .setPlaceholder('#FFFFFF')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(10)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (customId === QR_BTN_WIFI) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_QR_WIFI)
      .setTitle('QR Code Studio • Wi-Fi');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('wifi_ssid')
          .setLabel('SSID da rede')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(100)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('wifi_pass')
          .setLabel('Senha (opcional)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(120)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('wifi_sec')
          .setLabel('Segurança (WPA, WEP ou nopass)')
          .setPlaceholder('WPA')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(12)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (customId === QR_BTN_TEMP) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_QR_TEMP)
      .setTitle('QR Code Studio • Temporário');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('qr_temp_content')
          .setLabel('Link ou Texto')
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1000)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('qr_temp_mins')
          .setLabel('Validade em minutos (1 a 1440)')
          .setPlaceholder('15')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(4)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (customId === BTN_PROFILE) {
    const profile = getOrCreateProfile(interaction.user.id);
    const profileContainer = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            '### Profile Editor • Vexora',
            'Personalize sua identidade na Vexora.',
            `**Status:** ${profile.statusText || 'não definido'}`,
            `**Bio:** ${profile.bio || 'não configurada'}`,
            `**Cores:** destaque \`${profile.accentHex}\` | fundo \`${profile.bgHex}\``,
            `**Banner / Avatar customizado:** ${
              profile.bannerUrl || profile.customAvatarUrl
                ? 'configurado'
                : 'padrão'
            }`,
            `**Emblemas:** ${
              profile.badges.length > 0 ? profile.badges.join(', ') : 'nenhum'
            }`,
            `**Perfis favoritos:** ${profile.favorites.length}`,
            `**Mensagens registradas:** ${profile.messagesCount}`,
          ].join('\n')
        )
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(PROFILE_BTN_EDIT)
            .setLabel('Editar Perfil')
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId(PROFILE_BTN_PNG)
            .setLabel('Gerar Cartão PNG')
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(PROFILE_BTN_FAV)
            .setLabel('Favoritar Usuário')
            .setStyle(ButtonStyle.Secondary)
        )
      );

    await interaction.reply({
      components: [profileContainer],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === PROFILE_BTN_EDIT) {
    const current = getOrCreateProfile(interaction.user.id);
    const modal = new ModalBuilder()
      .setCustomId(MODAL_PROFILE_EDIT)
      .setTitle('Profile Editor • Vexora');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prof_status')
          .setLabel('Status personalizado')
          .setValue(String(current.statusText ?? ''))
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(80)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prof_bio')
          .setLabel('Biografia e informações')
          .setValue(String(current.bio ?? ''))
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
          .setMaxLength(300)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prof_colors')
          .setLabel('Cores (DestaqueHex, FundoHex)')
          .setValue(`${current.accentHex}, ${current.bgHex}`)
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(30)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prof_banner')
          .setLabel('URL do Banner (opcional)')
          .setValue(String(current.bannerUrl ?? ''))
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(300)
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('prof_avatar')
          .setLabel('URL do Avatar (opcional)')
          .setValue(String(current.customAvatarUrl ?? ''))
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(300)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (customId === PROFILE_BTN_PNG) {
    await interaction.deferReply({
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    const profile = getOrCreateProfile(interaction.user.id);
    const png = await renderProfileCardPng(
      interaction.user,
      profile,
      interaction.guild?.memberCount
    );
    const fileName = `profile-${interaction.user.id}.png`;
    const file = new AttachmentBuilder(png, { name: fileName });
    const container = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          '### Cartão de Perfil • Vexora\nCartão gerado em PNG.'
        )
      )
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

  if (customId === PROFILE_BTN_FAV) {
    const modal = new ModalBuilder()
      .setCustomId(MODAL_PROFILE_FAV)
      .setTitle('Favoritar Perfil');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('fav_uid')
          .setLabel('ID do usuário no Discord')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(30)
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

  if (customId === MODAL_PROMPT) {
    const tema = interaction.fields.getTextInputValue('prompt_tema').trim();
    const contexto = interaction.fields.getTextInputValue('prompt_contexto').trim();

    const promptText = [
      `Atue como especialista em **${tema}**.`,
      `Contexto e objetivo: ${contexto}.`,
      'Responda de forma clara, estruturada, com exemplos práticos, boas práticas e tratamento de erros.',
    ].join('\n\n');

    const container = new ContainerBuilder().addTextDisplayComponents(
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

  if (customId === MODAL_QR_TEXT) {
    await interaction.deferReply({
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    const content = interaction.fields.getTextInputValue('qr_content').trim();
    const darkColor = normalizeHex(
      interaction.fields.getTextInputValue('qr_dark'),
      '#000000'
    );
    const lightColor = normalizeHex(
      interaction.fields.getTextInputValue('qr_light'),
      '#FFFFFF'
    );

    const { buffer } = await generateQrPngBuffer({
      mode: 'text',
      content,
      darkColor,
      lightColor,
    });

    const fileName = 'qrcode.png';
    const file = new AttachmentBuilder(buffer, { name: fileName });
    const container = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `### QR Code Gerado\n**Cores:** \`${darkColor}\` / \`${lightColor}\``
        )
      )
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

  if (customId === MODAL_QR_WIFI) {
    await interaction.deferReply({
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    const wifiSsid = interaction.fields.getTextInputValue('wifi_ssid').trim();
    const wifiPassword = interaction.fields.getTextInputValue('wifi_pass');
    const rawSec = interaction.fields
      .getTextInputValue('wifi_sec')
      .trim()
      .toUpperCase();
    const wifiSecurity: 'WPA' | 'WEP' | 'nopass' =
      rawSec === 'WEP' || rawSec === 'NOPASS'
        ? rawSec === 'NOPASS'
          ? 'nopass'
          : 'WEP'
        : 'WPA';

    const { buffer } = await generateQrPngBuffer({
      mode: 'wifi',
      content: wifiSsid,
      wifiSsid,
      wifiPassword,
      wifiSecurity,
      darkColor: '#000000',
      lightColor: '#FFFFFF',
    });

    const fileName = 'qrcode-wifi.png';
    const file = new AttachmentBuilder(buffer, { name: fileName });
    const container = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `### QR Code Wi-Fi Gerado\n**Rede:** \`${wifiSsid}\` • **Segurança:** \`${wifiSecurity}\``
        )
      )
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

  if (customId === MODAL_QR_TEMP) {
    await interaction.deferReply({
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    const content = interaction.fields
      .getTextInputValue('qr_temp_content')
      .trim();
    const minsParsed = Number.parseInt(
      interaction.fields.getTextInputValue('qr_temp_mins').trim() || '15',
      10
    );
    const ttlMinutes = Number.isFinite(minsParsed) ? minsParsed : 15;

    const { buffer, expiresAt } = await generateQrPngBuffer({
      mode: 'temp',
      content,
      darkColor: '#000000',
      lightColor: '#FFFFFF',
      ttlMinutes,
    });

    const fileName = 'qrcode-temporario.png';
    const file = new AttachmentBuilder(buffer, { name: fileName });
    const expStr = expiresAt ? new Date(expiresAt).toISOString() : '—';
    const container = new ContainerBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `### QR Code Temporário Gerado\n**Validade:** ${ttlMinutes} min\n**Expira em (UTC):** \`${expStr}\``
        )
      )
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

  if (customId === MODAL_PROFILE_EDIT) {
    const store = loadHubData();
    const current = getOrCreateProfile(interaction.user.id);
    const statusText = interaction.fields.getTextInputValue('prof_status').trim();
    const bio = interaction.fields.getTextInputValue('prof_bio').trim();
    const colorsRaw = interaction.fields.getTextInputValue('prof_colors').trim();
    const bannerUrl = interaction.fields.getTextInputValue('prof_banner').trim();
    const customAvatarUrl = interaction.fields
      .getTextInputValue('prof_avatar')
      .trim();

    const [accentRaw, bgRaw] = colorsRaw.split(',').map((s) => s.trim());
    const accentHex = normalizeHex(accentRaw || '', current.accentHex);
    const bgHex = normalizeHex(bgRaw || '', current.bgHex);

    store.profiles[interaction.user.id] = {
      ...current,
      statusText,
      bio,
      accentHex,
      bgHex,
      bannerUrl,
      customAvatarUrl,
      updatedAt: new Date().toISOString(),
    };
    saveHubData(store);

    const container = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '### Alterações Salvas no Perfil\nSeu perfil na Vexora foi atualizado.'
      )
    );

    await interaction.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  if (customId === MODAL_PROFILE_FAV) {
    const targetId = interaction.fields.getTextInputValue('fav_uid').trim();
    const store = loadHubData();
    const current = getOrCreateProfile(interaction.user.id);

    if (!/^\d{17,20}$/.test(targetId)) {
      const err = new ContainerBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent('ID de usuário inválido.')
      );
      await interaction.reply({
        components: [err],
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      });
      return true;
    }

    if (!current.favorites.includes(targetId)) {
      current.favorites.push(targetId);
      store.profiles[interaction.user.id] = current;
      saveHubData(store);
    }

    const ok = new ContainerBuilder().addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `### Favorito Salvo\nUsuário \`${targetId}\` salvo nos favoritos (total: ${current.favorites.length}).`
      )
    );

    await interaction.reply({
      components: [ok],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }

  return false;
}
