import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonInteraction,
  ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
  Message, MessageFlags, ModalBuilder, ModalSubmitInteraction, PermissionFlagsBits,
  SeparatorBuilder, SeparatorSpacingSize, TextChannel, TextDisplayBuilder,
  TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { microbitPanel } from './microbit.ts';

const STATE_FILE = process.env.PANELS_HUB_STATE_PATH?.trim() || './data/panels-hub-state.json';
const HUB_DATA_FILE = resolve(process.cwd(), 'data', 'vexora-hub.json');
const OWNER_IDS = new Set(['1470421990744784978', '808786374294896691', '1339727259300397178']);

export const HUB_BTN_IDS = {
  video: 'panels_hub:btn:video', image: 'panels_hub:btn:image',
  prompt: 'panels_hub:btn:prompt', qr: 'panels_hub:btn:qr',
} as const;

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

interface PanelsHubState { channelId: string | null; bannerUrl?: string }
export interface UserProfileData {
  bio: string; statusText: string; accentHex: string; bgHex: string;
  bannerUrl: string; customAvatarUrl: string; favorites: string[];
  badges: string[]; messagesCount: number; updatedAt: string;
}
interface TempQrRecord { id: string; payload: string; expiresAt: number }
interface HubStoreData { profiles: Record<string, UserProfileData>; tempQrs: Record<string, TempQrRecord> }

function isOwner(userId: string): boolean { return OWNER_IDS.has(userId); }
function isSafeHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const host = url.hostname.toLowerCase();
    return !['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(host) &&
      !/^10\./.test(host) && !/^192\.168\./.test(host) && !/^172\.(1[6-9]|2[0-9]|3[01])\./.test(host);
      !/^172\\.(1[6-9]|2[0-9]|3[01])\\./.test(host);
  } catch { return false; }
}
function loadState(): PanelsHubState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as Partial<PanelsHubState>;
      return { channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
        bannerUrl: typeof parsed.bannerUrl === 'string' ? parsed.bannerUrl : undefined };
    }
  } catch (err) { console.error('[Painéis] Falha ao carregar estado:', err); }
  return { channelId: null, bannerUrl: undefined };
}
function saveState(value: PanelsHubState): void {
  try { mkdirSync(dirname(STATE_FILE), { recursive: true }); writeFileSync(STATE_FILE, JSON.stringify(value, null, 2), 'utf8'); }
  catch (err) { console.error('[Painéis] Falha ao salvar estado:', err); }
}
function loadHubData(): HubStoreData {
  try {
    if (existsSync(HUB_DATA_FILE)) {
      const raw = JSON.parse(readFileSync(HUB_DATA_FILE, 'utf8')) as Partial<HubStoreData>;
      return { profiles: raw.profiles ?? {}, tempQrs: raw.tempQrs ?? {} };
    }
  } catch (err) { console.error('[Painéis] Falha ao carregar dados do hub:', err); }
  return { profiles: {}, tempQrs: {} };
}
function saveHubData(data: HubStoreData): void {
  try { mkdirSync(dirname(HUB_DATA_FILE), { recursive: true }); writeFileSync(HUB_DATA_FILE, JSON.stringify(data, null, 2), 'utf8'); }
  catch (err) { console.error('[Painéis] Falha ao salvar dados do hub:', err); }
}
let state: PanelsHubState = loadState();

export function getOrCreateProfile(userId: string): UserProfileData {
  const store = loadHubData();
  if (!store.profiles[userId]) {
    store.profiles[userId] = { bio: '', statusText: '', accentHex: '#5865F2', bgHex: '#111214',
      bannerUrl: '', customAvatarUrl: '', favorites: [], badges: [], messagesCount: 0, updatedAt: new Date().toISOString() };
    saveHubData(store);
  }
  return store.profiles[userId];
}
export function incrementUserMessageCount(userId: string): void {
  const store = loadHubData();
  const profile = store.profiles[userId] ?? {
    bio: '', statusText: '', accentHex: '#5865F2', bgHex: '#111214',
    bannerUrl: '', customAvatarUrl: '', favorites: [], badges: [], messagesCount: 0, updatedAt: new Date().toISOString(),
  };
  profile.messagesCount += 1;
  profile.updatedAt = new Date().toISOString();
  store.profiles[userId] = profile;
  saveHubData(store);
}
function normalizeHex(input: string, fallback: string): string {
  const value = input.trim();
  if (/^#?[0-9A-Fa-f]{6}$/.test(value)) return (value.startsWith('#') ? value : '#' + value).toUpperCase();
  return fallback;
}
function escapeWifiField(value: string): string { return value.replace(/([\\;,:"])/g, '\\$1'); }

async function generateQrPngBuffer(opts: {
  mode: 'text' | 'wifi' | 'temp'; content: string; wifiSsid?: string;
  wifiPassword?: string; wifiSecurity?: 'WPA' | 'WEP' | 'nopass';
  darkColor: string; lightColor: string; ttlMinutes?: number;
}): Promise<{ buffer: Buffer; expiresAt?: number }> {
  let encodedValue = opts.content.trim();
  let expiresAt: number | undefined;
  if (opts.mode === 'wifi') {
    encodedValue = `WIFI:T:${opts.wifiSecurity ?? 'WPA'};S:${escapeWifiField((opts.wifiSsid ?? '').trim())};P:${escapeWifiField((opts.wifiPassword ?? '').trim())};;`;
  } else if (opts.mode === 'temp') {
    const minutes = Math.max(1, Math.min(1440, opts.ttlMinutes ?? 15));
    expiresAt = Date.now() + minutes * 60_000;
    const id = randomUUID().slice(0, 8);
    const store = loadHubData();
    for (const [key, record] of Object.entries(store.tempQrs)) if (record.expiresAt <= Date.now()) delete store.tempQrs[key];
    store.tempQrs[id] = { id, payload: encodedValue, expiresAt };
    saveHubData(store);
    encodedValue = `QR-TEMP:${id}|EXP:${new Date(expiresAt).toISOString()}|DATA:${encodedValue}`;
  }
  const buffer = await QRCode.toBuffer(encodedValue, { type: 'png', errorCorrectionLevel: 'M', margin: 2, width: 512,
    color: { dark: opts.darkColor, light: opts.lightColor } });
  return { buffer, expiresAt };
}

async function renderProfileCardPng(
  user: ButtonInteraction['user'] | ModalSubmitInteraction['user'],
  profile: UserProfileData, guildMemberCount?: number,
): Promise<Buffer> {
  const width = 900, height = 340;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = profile.bgHex || '#111214'; ctx.fillRect(0, 0, width, height);
  if (profile.bannerUrl && isSafeHttpUrl(profile.bannerUrl)) {
    try { const img = await loadImage(profile.bannerUrl); ctx.drawImage(img, 0, 0, width, 110); }
    catch { ctx.fillStyle = profile.accentHex || '#5865F2'; ctx.fillRect(0, 0, width, 110); }
  } else { ctx.fillStyle = profile.accentHex || '#5865F2'; ctx.fillRect(0, 0, width, 110); }
  ctx.fillStyle = 'rgba(17,18,20,0.88)'; ctx.fillRect(0, 110, width, height - 110);
  const avatarSrc = profile.customAvatarUrl && isSafeHttpUrl(profile.customAvatarUrl)
    ? profile.customAvatarUrl : user.displayAvatarURL({ extension: 'png', size: 256 });
  const avatarSize = 128, avatarX = 36, avatarY = 58;
  ctx.save(); ctx.beginPath(); ctx.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
  try { const avatar = await loadImage(avatarSrc); ctx.drawImage(avatar, avatarX, avatarY, avatarSize, avatarSize); }
  catch { ctx.fillStyle = '#2B2D31'; ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize); }
  ctx.restore();
  ctx.strokeStyle = profile.accentHex || '#5865F2'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2); ctx.stroke();
  const textX = avatarX + avatarSize + 28;
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 28px Sans'; ctx.fillText((user.globalName ?? user.username).slice(0, 36), textX, 152);
  ctx.fillStyle = '#B5BAC1'; ctx.font = '16px Sans'; ctx.fillText(`Status: ${(profile.statusText || 'não definido').slice(0, 65)}`, textX, 182);
  ctx.fillStyle = '#DBDEE1'; ctx.fillText(profile.bio ? profile.bio.slice(0, 95) : 'Bio não configurada.', textX, 214);
  ctx.fillStyle = '#949BA4'; ctx.font = '15px Sans';
  const stats = `Mensagens: ${profile.messagesCount} | Favoritos: ${profile.favorites.length} | Emblemas: ${profile.badges.join(', ') || 'nenhum'}`;
  ctx.fillText(stats.slice(0, 105), 36, 268);
  if (typeof guildMemberCount === 'number') { ctx.fillStyle = '#72767D'; ctx.font = '14px Sans'; ctx.fillText(`Vexora • Membros: ${guildMemberCount}`, 36, 302); }
  return canvas.toBuffer('image/png');
}

export function buildPanelsHub(bannerUrl?: string): ContainerBuilder {
  const container = new ContainerBuilder();
  if (bannerUrl) container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
    new MediaGalleryItemBuilder().setURL(bannerUrl).setDescription('Painéis do Servidor')));
  return container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('## Painéis\\nCentral de ferramentas criativas do Vexora.'))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent([
      '### Ferramentas disponíveis',
      '**Editor de Vídeo ·** Edite vídeos automaticamente a partir das suas instruções.',
      '**Editor de Imagem ·** Acesse ferramentas de edição de imagens.',
      '**Gerar Prompt ·** Crie prompts estruturados com ajuda da IA.',
      '**QR Code ·** Gere QR Codes personalizados em PNG.',
    ].join('\\n')))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(HUB_BTN_IDS.video).setLabel('Editor de Vídeo').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(HUB_BTN_IDS.image).setLabel('Editor de Imagem').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(HUB_BTN_IDS.prompt).setLabel('Gerar Prompt').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(HUB_BTN_IDS.qr).setLabel('QR Code').setStyle(ButtonStyle.Secondary)))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('-# Painéis oficiais do Nyvox. Selecione uma opção abaixo para começar.'));
}

function isImageAttachment(url: string, contentType: string | null): boolean {
  return Boolean(contentType?.startsWith('image/')) || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url);
}
export async function handlePanelsHubPrefix(message: Message): Promise<boolean> {
  if (!message.guild) return false;
  const match = /^\.\s*pain(?:eis|éis)(?:\s+(https?:\/\/\S+))?\s*$/i.exec(message.content.trim());
  if (!match) return false;
  if (!isOwner(message.author.id)) return true;
  if (!message.channel.isTextBased() || !('send' in message.channel)) return true;
  const attachedImage = message.attachments.find(att => isImageAttachment(att.url, att.contentType));
  const customUrl = match[1];
  const files: AttachmentBuilder[] = [];
  let bannerSource: string | undefined;
  if (attachedImage) {
    const ext = /\\.(png|jpe?g|webp|gif)/i.exec(attachedImage.name || attachedImage.url);
    const filename = `paineis-banner.${ext ? ext[1].toLowerCase() : 'png'}`;
    files.push(new AttachmentBuilder(attachedImage.url, { name: filename }));
    bannerSource = `attachment://${filename}`;
  } else if (customUrl && isSafeHttpUrl(customUrl)) bannerSource = customUrl;
  else if (existsSync('assets/paineis-banner.png')) {
    files.push(new AttachmentBuilder('assets/paineis-banner.png', { name: 'paineis-banner.png' }));
    bannerSource = 'attachment://paineis-banner.png';
  } else if (state.bannerUrl && isSafeHttpUrl(state.bannerUrl)) bannerSource = state.bannerUrl;
  const sent = await (message.channel as TextChannel).send({ components: [buildPanelsHub(bannerSource)], files, flags: MessageFlags.IsComponentsV2 });
  state.channelId = sent.channelId;
  state.bannerUrl = bannerSource?.startsWith('attachment://') ? undefined : bannerSource;
  saveState(state);
  await message.reply({ content: `✅ Painel de **Painéis** enviado em <#${state.channelId}>.`, allowedMentions: { parse: [] } });
  return true;
}

function input(customId: string, label: string, style = TextInputStyle.Short, required = false, maxLength = 300, placeholder?: string, value?: string) {
  const field = new TextInputBuilder().setCustomId(customId).setLabel(label).setStyle(style).setRequired(required).setMaxLength(maxLength);
  if (placeholder) field.setPlaceholder(placeholder);
  if (value) field.setValue(value);
  return new ActionRowBuilder<TextInputBuilder>().addComponents(field);
}
function modal(customId: string, title: string, rows: ActionRowBuilder<TextInputBuilder>[]) {
  return new ModalBuilder().setCustomId(customId).setTitle(title).addComponents(...rows);
}
function privateContainer(content: string) {
  return new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
}
function imageResult(title: string, description: string, filename: string) {
  return new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${title}\n${description}`))
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${filename}`)));
}

export async function handlePanelsHubButton(interaction: ButtonInteraction): Promise<boolean> {
  const id = interaction.customId;
  if (id === HUB_BTN_IDS.video || id === HUB_BTN_IDS.image) {
    const label = id === HUB_BTN_IDS.video ? 'Editor de Vídeo' : 'Editor de Imagem';
    await interaction.reply({
      components: [privateContainer(`### ${label}\\nA opção está disponível no painel, mas o serviço de processamento ainda não foi conectado. Nenhum arquivo será alterado nesta etapa.`)],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
    return true;
  }
  if (id === HUB_BTN_IDS.prompt) {
    await interaction.showModal(modal(MODAL_PROMPT, 'Gerar Prompt', [
      input('prompt_tema', 'Tema', TextInputStyle.Short, true, 120, 'Ex.: Script de Roblox'),
      input('prompt_contexto', 'Contexto', TextInputStyle.Paragraph, true, 1500, 'Descreva o objetivo e os requisitos'),
    ]));
    return true;
  }
  if (id === HUB_BTN_IDS.microbit) {
    const allowAttachments = interaction.appPermissions?.has(PermissionFlagsBits.AttachFiles) ?? false;
    await interaction.reply({ ...microbitPanel(allowAttachments), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    return true;
  }
  if (id === HUB_BTN_IDS.qr) {
    const menu = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent('### QR Code Studio\nEscolha o tipo de QR Code para gerar o arquivo **PNG**.'))
      .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(QR_BTN_TEXT).setLabel('Link / Texto').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(QR_BTN_WIFI).setLabel('Wi-Fi').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(QR_BTN_TEMP).setLabel('QR Temporário').setStyle(ButtonStyle.Secondary)));
    await interaction.reply({ components: [menu], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    return true;
  }
  if (id === QR_BTN_TEXT) {
    await interaction.showModal(modal(MODAL_QR_TEXT, 'QR Code Studio • Link / Texto', [
      input('qr_content', 'Link ou Texto', TextInputStyle.Paragraph, true, 1000),
      input('qr_dark', 'Cor do QR (Hex opcional)', TextInputStyle.Short, false, 10, '#000000'),
      input('qr_light', 'Cor do Fundo (Hex opcional)', TextInputStyle.Short, false, 10, '#FFFFFF'),
    ])); return true;
  }
  if (id === QR_BTN_WIFI) {
    await interaction.showModal(modal(MODAL_QR_WIFI, 'QR Code Studio • Wi-Fi', [
      input('wifi_ssid', 'SSID da rede', TextInputStyle.Short, true, 100),
      input('wifi_pass', 'Senha (opcional)', TextInputStyle.Short, false, 120),
      input('wifi_sec', 'Segurança (WPA, WEP ou nopass)', TextInputStyle.Short, false, 12, 'WPA'),
    ])); return true;
  }
  if (id === QR_BTN_TEMP) {
    await interaction.showModal(modal(MODAL_QR_TEMP, 'QR Code Studio • Temporário', [
      input('qr_temp_content', 'Link ou Texto', TextInputStyle.Paragraph, true, 1000),
      input('qr_temp_mins', 'Validade em minutos (1 a 1440)', TextInputStyle.Short, false, 4, '15'),
    ])); return true;
  }
  if (id === HUB_BTN_IDS.profile) {
    const p = getOrCreateProfile(interaction.user.id);
    const panel = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent([
      '### Profile Editor • Vexora', 'Personalize sua identidade na Vexora.',
      `**Status:** ${p.statusText || 'não definido'}`, `**Bio:** ${p.bio || 'não configurada'}`,
      `**Cores:** destaque \`${p.accentHex}\` | fundo \`${p.bgHex}\` `,
      `**Banner / Avatar customizado:** ${p.bannerUrl || p.customAvatarUrl ? 'configurado' : 'padrão'}`,
      `**Emblemas:** ${p.badges.join(', ') || 'nenhum'}`, `**Perfis favoritos:** ${p.favorites.length}`,
      `**Mensagens registradas:** ${p.messagesCount}`,
    ].join('\n'))).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(PROFILE_BTN_EDIT).setLabel('Editar Perfil').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(PROFILE_BTN_PNG).setLabel('Gerar Cartão PNG').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(PROFILE_BTN_FAV).setLabel('Favoritar Usuário').setStyle(ButtonStyle.Secondary)));
    await interaction.reply({ components: [panel], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    return true;
  }
  if (id === PROFILE_BTN_EDIT) {
    const p = getOrCreateProfile(interaction.user.id);
    await interaction.showModal(modal(MODAL_PROFILE_EDIT, 'Profile Editor • Vexora', [
      input('prof_status', 'Status personalizado', TextInputStyle.Short, false, 80, undefined, p.statusText),
      input('prof_bio', 'Biografia e informações', TextInputStyle.Paragraph, false, 300, undefined, p.bio),
      input('prof_colors', 'Cores (DestaqueHex, FundoHex)', TextInputStyle.Short, false, 30, undefined, `${p.accentHex}, ${p.bgHex}`),
      input('prof_banner', 'URL do Banner (opcional)', TextInputStyle.Short, false, 300, undefined, p.bannerUrl),
      input('prof_avatar', 'URL do Avatar (opcional)', TextInputStyle.Short, false, 300, undefined, p.customAvatarUrl),
    ])); return true;
  }
  if (id === PROFILE_BTN_PNG) {
    await interaction.deferReply({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    try {
      const p = getOrCreateProfile(interaction.user.id);
      const png = await renderProfileCardPng(interaction.user, p, interaction.guild?.memberCount);
      const filename = `profile-${interaction.user.id}.png`;
      await interaction.editReply({ components: [imageResult('Cartão de Perfil • Vexora', 'Cartão gerado em PNG.', filename)], files: [new AttachmentBuilder(png, { name: filename })] });
    } catch (err) {
      console.error('[Profile Card] Falha ao gerar PNG:', err);
      await interaction.editReply({ components: [privateContainer('Não foi possível gerar o cartão agora. Verifique as URLs de imagem e tente novamente.')] });
    }
    return true;
  }
  if (id === PROFILE_BTN_FAV) {
    await interaction.showModal(modal(MODAL_PROFILE_FAV, 'Favoritar Perfil', [
      input('fav_uid', 'ID do usuário no Discord', TextInputStyle.Short, true, 30),
    ])); return true;
  }
  return false;
}

export async function handlePanelsHubModal(interaction: ModalSubmitInteraction): Promise<boolean> {
  const id = interaction.customId;
  if (id === MODAL_PROMPT) {
    const tema = interaction.fields.getTextInputValue('prompt_tema').trim();
    const contexto = interaction.fields.getTextInputValue('prompt_contexto').trim();
    const promptText = [
      `Atue como especialista em ${tema}.`, `Contexto e objetivo: ${contexto}.`,
      'Responda de forma clara, estruturada, com exemplos práticos, boas práticas e tratamento de erros.',
    ].join('\n\n');
    await interaction.reply({ components: [privateContainer("### Prompt Gerado\n**Tema:** " + tema + "\n\n```text\n" + promptText + "\n```")], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    return true;
  }
  if (id === MODAL_QR_TEXT || id === MODAL_QR_WIFI || id === MODAL_QR_TEMP) {
    await interaction.deferReply({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    try {
      let opts: Parameters<typeof generateQrPngBuffer>[0];
      let description: string;
      let filename: string;
      if (id === MODAL_QR_TEXT) {
        const content = interaction.fields.getTextInputValue('qr_content').trim();
        opts = { mode: 'text', content, darkColor: normalizeHex(interaction.fields.getTextInputValue('qr_dark'), '#000000'), lightColor: normalizeHex(interaction.fields.getTextInputValue('qr_light'), '#FFFFFF') };
        description = `Cores: \`${opts.darkColor}\` / \`${opts.lightColor}\``; filename = 'qrcode.png';
      } else if (id === MODAL_QR_WIFI) {
        const ssid = interaction.fields.getTextInputValue('wifi_ssid').trim();
        const sec = interaction.fields.getTextInputValue('wifi_sec').trim().toUpperCase();
        const security: 'WPA' | 'WEP' | 'nopass' = sec === 'WEP' ? 'WEP' : sec === 'NOPASS' ? 'nopass' : 'WPA';
        opts = { mode: 'wifi', content: ssid, wifiSsid: ssid, wifiPassword: interaction.fields.getTextInputValue('wifi_pass'), wifiSecurity: security, darkColor: '#000000', lightColor: '#FFFFFF' };
        description = `Rede: \`${ssid}\` • Segurança: \`${security}\``; filename = 'qrcode-wifi.png';
      } else {
        const content = interaction.fields.getTextInputValue('qr_temp_content').trim();
        const raw = interaction.fields.getTextInputValue('qr_temp_mins').trim();
        const parsed = raw ? Number.parseInt(raw, 10) : 15;
        const ttl = Math.max(1, Math.min(1440, Number.isFinite(parsed) ? parsed : 15));
        opts = { mode: 'temp', content, darkColor: '#000000', lightColor: '#FFFFFF', ttlMinutes: ttl };
        description = `Validade: ${ttl} min. O QR contém um identificador temporário e seus dados codificados.`; filename = 'qrcode-temporario.png';
      }
      const result = await generateQrPngBuffer(opts);
      if (result.expiresAt) description += `\nExpira em (UTC): \`${new Date(result.expiresAt).toISOString()}\``;
      await interaction.editReply({ components: [imageResult('QR Code Gerado', description, filename)], files: [new AttachmentBuilder(result.buffer, { name: filename })] });
    } catch (err) {
      console.error('[QR Studio] Falha ao gerar QR:', err);
      await interaction.editReply({ components: [privateContainer('Não foi possível gerar o QR Code. Verifique os dados e tente novamente.')] });
    }
    return true;
  }
  if (id === MODAL_PROFILE_EDIT) {
    const store = loadHubData();
    const current = store.profiles[interaction.user.id] ?? getOrCreateProfile(interaction.user.id);
    const statusText = interaction.fields.getTextInputValue('prof_status').trim();
    const bio = interaction.fields.getTextInputValue('prof_bio').trim();
    const colors = interaction.fields.getTextInputValue('prof_colors').trim().split(',').map(s => s.trim());
    const bannerUrl = interaction.fields.getTextInputValue('prof_banner').trim();
    const customAvatarUrl = interaction.fields.getTextInputValue('prof_avatar').trim();
    if ((bannerUrl && !isSafeHttpUrl(bannerUrl)) || (customAvatarUrl && !isSafeHttpUrl(customAvatarUrl))) {
      await interaction.reply({ components: [privateContainer('As URLs do banner e avatar devem ser HTTP/HTTPS válidas e não podem apontar para endereços locais.')], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      return true;
    }
    store.profiles[interaction.user.id] = { ...current, statusText, bio,
      accentHex: normalizeHex(colors[0] ?? '', current.accentHex),
      bgHex: normalizeHex(colors[1] ?? '', current.bgHex),
      bannerUrl, customAvatarUrl, updatedAt: new Date().toISOString() };
    saveHubData(store);
    await interaction.reply({ components: [privateContainer('### Alterações Salvas no Perfil\nSeu perfil na Vexora foi atualizado.')], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    return true;
  }
  if (id === MODAL_PROFILE_FAV) {
    const targetId = interaction.fields.getTextInputValue('fav_uid').trim();
    if (!/^\d{17,20}$/.test(targetId)) {
      await interaction.reply({ components: [privateContainer('ID de usuário inválido.')], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      return true;
    }
    if (targetId === interaction.user.id) {
      await interaction.reply({ components: [privateContainer('Você não pode favoritar seu próprio perfil.')], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      return true;
    }
    const store = loadHubData();
    const current = store.profiles[interaction.user.id] ?? getOrCreateProfile(interaction.user.id);
    if (!current.favorites.includes(targetId)) current.favorites.push(targetId);
    store.profiles[interaction.user.id] = current; saveHubData(store);
    await interaction.reply({ components: [privateContainer(`### Favorito Salvo\nUsuário \`${targetId}\` salvo nos favoritos (total: ${current.favorites.length}).`)], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    return true;
  }
  return false;
}
