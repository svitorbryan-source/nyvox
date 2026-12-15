import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, ModalBuilder,
  SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder, TextInputBuilder,
  TextInputStyle, escapeMarkdown,
} from 'discord.js';
import type { ButtonInteraction, Message, ModalSubmitInteraction } from 'discord.js';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { RuleError } from './economy.ts';

const require = createRequire(import.meta.url);
const ffmpeg = require('ffmpeg-static') as string | null;
const PREFIX = 'nyvox:media:';
const PURPLE = 0x8b5cf6;
const MAX_FILE = 40 * 1024 * 1024;
const MAX_RESULT = 24 * 1024 * 1024;
const TTL = 5 * 60_000;
const MAX_CONCURRENT_JOBS = 1;
const txt = (s: string) => new TextDisplayBuilder().setContent(s);
const sep = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const row = (...b: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(...b);
const button = (id: string, label: string, style = ButtonStyle.Primary, emoji?: string) => {
  const b = new ButtonBuilder().setCustomId(PREFIX + id).setLabel(label).setStyle(style);
  if (emoji) b.setEmoji(emoji);
  return b;
};
type Kind = 'video' | 'image';
type Session = {
  kind: Kind; guildId: string; channelId: string; userId: string;
  objective: string; direction: string; audio?: string; expires: number;
  interaction: ModalSubmitInteraction;
};
const sessions = new Map<string, Session>();
const jobs = new Set<string>();
const key = (g: string, c: string, u: string) => g + ':' + c + ':' + u;

export function mediaStudioPanel() {
  const c = new ContainerBuilder().setAccentColor(PURPLE)
    .addTextDisplayComponents(txt('# Vexora Video AI\nCentral de criação • vídeo, imagem e QR Code'))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(txt(
      '**EDITOR DE VÍDEO**\nEnvie um vídeo e escolha estilo, formato e áudio. O Nyvox aplica os ajustes e devolve o MP4.\n\n' +
      '**EDITOR DE IMAGEM**\nEnvie uma imagem para correção de cor, nitidez, rotação e enquadramento.\n\n' +
      '**QR CODE**\nGere um QR Code em PNG para links e textos.\n\n' +
      '-# Após preencher o formulário, anexe o arquivo neste mesmo canal em até 5 minutos. Use um canal privado para proteger sua mídia. Limite: 40 MB por arquivo; vídeos de até 5 minutos.'
    ))
    .addSeparatorComponents(sep())
    .addActionRowComponents(row(
      button('video', 'Editor de vídeo', ButtonStyle.Primary, '🎬'),
      button('image', 'Editor de imagem', ButtonStyle.Secondary, '🖼️'),
      button('qr', 'Gerar QR Code', ButtonStyle.Secondary, '▦'),
    ));
  return { components: [c], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}
function field(id: string, label: string, placeholder: string, style = TextInputStyle.Paragraph, max = 900) {
  return new ActionRowBuilder<TextInputBuilder>().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(style).setMaxLength(max).setRequired(true),
  );
}
export function mediaStudioModal(kind: 'video' | 'image' | 'qr') {
  if (kind === 'video') return new ModalBuilder().setCustomId(PREFIX + 'submit:video').setTitle('Editor automático • vídeo')
    .addComponents(
      field('objective', 'Objetivo do vídeo', 'Ex.: Reels, TikTok, gameplay, trailer...', TextInputStyle.Short, 120),
      field('direction', 'Estilo, efeitos e formato', 'Ex.: cinematográfico, 9:16, vibrante, preto e branco...'),
      field('audio', 'Tratamento de áudio', 'Ex.: manter, normalizar, remover. Anexe música para substituir.', TextInputStyle.Paragraph, 400),
    );
  if (kind === 'image') return new ModalBuilder().setCustomId(PREFIX + 'submit:image').setTitle('Editor automático • imagem')
    .addComponents(
      field('objective', 'Resultado desejado', 'Ex.: thumbnail, foto profissional, arte de perfil...', TextInputStyle.Short, 120),
      field('direction', 'Ajustes e formato', 'Ex.: mais brilho, cores vibrantes, 1:1, 9:16, preto e branco...'),
    );
  return new ModalBuilder().setCustomId(PREFIX + 'submit:qr').setTitle('Gerar QR Code')
    .addComponents(field('payload', 'Link ou texto', 'https://exemplo.com ou texto curto', TextInputStyle.Paragraph, 1500));
}
const clean = (s: string) => s.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
const videoFile = (a: { contentType?: string | null; name: string }) =>
  /^video\/(mp4|webm|quicktime|x-matroska)$/i.test(a.contentType ?? '') || /\.(mp4|mov|webm|mkv)$/i.test(a.name);
const imageFile = (a: { contentType?: string | null; name: string }) =>
  /^image\/(png|jpe?g|webp|tiff|avif)$/i.test(a.contentType ?? '') || /\.(png|jpe?g|webp|tiff|avif)$/i.test(a.name);
const audioFile = (a: { contentType?: string | null; name: string }) =>
  /^audio\/(mpeg|mp4|wav|x-wav|ogg|aac|flac)$/i.test(a.contentType ?? '') || /\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(a.name);

async function download(url: string, path: string, size: number) {
  if (!size || size > MAX_FILE) throw new RuleError('Cada arquivo precisa ter até 40 MB.');
  const u = new URL(url);
  if (u.protocol !== 'https:' || !['cdn.discordapp.com', 'media.discordapp.net'].includes(u.hostname))
    throw new RuleError('Envie o arquivo diretamente pelo Discord.');
  const r = await fetch(u, { signal: AbortSignal.timeout(45_000) });
  if (!r.ok) throw new RuleError('Não consegui baixar o anexo. Envie novamente.');
  const data = Buffer.from(await r.arrayBuffer());
  if (!data.length || data.length > MAX_FILE) throw new RuleError('O arquivo excede 40 MB.');
  await writeFile(path, data, { flag: 'wx' });
}
function runFfmpeg(args: string[]) {
  if (!ffmpeg) throw new RuleError('FFmpeg não está disponível. Reinstale as dependências do Nyvox.');
  return new Promise<void>((resolve, reject) => {
    const p = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let log = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 180_000);
    p.stderr.on('data', b => { if (log.length < 5000) log += String(b); });
    p.once('error', e => { clearTimeout(timer); reject(e); });
    p.once('close', code => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(new Error('FFmpeg falhou: ' + log.slice(-900)));
    });
  });
}
function filters(direction: string) {
  const d = direction.toLowerCase(), f: string[] = [];
  if (/9\s*:\s*16|vertical|reels|tiktok|stories/.test(d)) f.push('scale=1080:1920:force_original_aspect_ratio=increase', 'crop=1080:1920');
  else if (/1\s*:\s*1|quadrad/.test(d)) f.push('scale=1080:1080:force_original_aspect_ratio=increase', 'crop=1080:1080');
  else f.push('scale=1920:1080:force_original_aspect_ratio=decrease', 'pad=1920:1080:(ow-iw)/2:(oh-ih)/2');
  if (/preto.?e.?branco|pb\b|grayscale|monocrom/.test(d)) f.push('hue=s=0');
  else if (/vintage|retr[oô]|filme/.test(d)) f.push('colorbalance=rs=0.04:gs=0.01:bs=-0.04', 'eq=contrast=1.08:saturation=0.84');
  else if (/vibrante|vivid|cores fortes/.test(d)) f.push('eq=saturation=1.22:contrast=1.06');
  if (/nitidez|sharpen/.test(d)) f.push('unsharp=5:5:0.55:3:3:0');
  if (/mais brilho|clarear|bright/.test(d)) f.push('eq=brightness=0.06');
  if (/mais contraste|contrast/.test(d)) f.push('eq=contrast=1.14');
  if (/cinem[aá]tico|cinematic/.test(d)) f.push('eq=contrast=1.08:saturation=0.92', 'vignette=PI/5');
  if (/lento|slow motion|c[aâ]mera lenta/.test(d)) f.push('setpts=1.25*PTS');
  if (/r[aá]pido|fast motion|acelerad/.test(d)) f.push('setpts=0.8*PTS');
  return f.join(',');
}
async function editVideo(input: string, music: string | undefined, output: string, direction: string, audioMode: string) {
  const d = direction.toLowerCase(), a = ['-hide_banner', '-loglevel', 'error', '-filter_threads', '1', '-filter_complex_threads', '1', '-y', '-i', input];
  if (music) a.push('-stream_loop', '-1', '-i', music);
  a.push('-map', '0:v:0');
  const af: string[] = [];
  if (music) { a.push('-map', '1:a:0', '-shortest'); af.push('loudnorm=I=-16:TP=-1.5:LRA=11'); }
  else if (/sem [aá]udio|remover [aá]udio|mudo|mute/.test(audioMode.toLowerCase())) a.push('-an');
  else {
    a.push('-map', '0:a?');
    if (/normalizar|volume|mais alto|limpar [aá]udio/.test(audioMode.toLowerCase())) af.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }
  if (/lento|slow motion|c[aâ]mera lenta/.test(d)) af.push('atempo=0.8');
  if (/r[aá]pido|fast motion|acelerad/.test(d)) af.push('atempo=1.25');
  if (af.length) a.push('-af', af.join(','));
  a.push('-vf', filters(direction), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-threads:v', '2', '-movflags', '+faststart', '-t', '300', output);
  await runFfmpeg(a);
}
async function editImage(input: string, output: string, direction: string, name: string) {
  const d = direction.toLowerCase(), meta = await sharp(input, { limitInputPixels: 80_000_000 }).metadata();
  let p = sharp(input, { limitInputPixels: 80_000_000 }).rotate();
  if (/9\s*:\s*16|vertical|reels|tiktok|stories/.test(d)) p = p.resize(1080, 1920, { fit: 'cover', position: 'attention' });
  else if (/1\s*:\s*1|quadrad/.test(d)) p = p.resize(1080, 1080, { fit: 'cover', position: 'attention' });
  else if (/16\s*:\s*9|horizontal|youtube/.test(d)) p = p.resize(1920, 1080, { fit: 'contain', background: '#111111' });
  else p = p.resize(1920, 1920, { fit: 'inside', withoutEnlargement: true });
  let brightness = /mais brilho|clarear|bright/.test(d) ? 1.12 : /escurecer|dark/.test(d) ? 0.88 : 1;
  const saturation = /preto.?e.?branco|pb\b|grayscale|monocrom/.test(d) ? 0 : /vintage|retr[oô]|filme/.test(d) ? 0.82 : /vibrante|vivid|cores fortes/.test(d) ? 1.24 : 1.04;
  p = p.modulate({ brightness, saturation });
  if (/nitidez|sharpen/.test(d)) p = p.sharpen({ sigma: 1.1 });
  const ext = extname(name).toLowerCase();
  if (ext === '.png' || meta.hasAlpha) { const out = output.replace(/\.[^.]+$/, '.png'); await p.png({ compressionLevel: 8 }).toFile(out); return out; }
  if (ext === '.webp') { const out = output.replace(/\.[^.]+$/, '.webp'); await p.webp({ quality: 90 }).toFile(out); return out; }
  const out = output.replace(/\.[^.]+$/, '.jpg'); await p.jpeg({ quality: 90, mozjpeg: true }).toFile(out); return out;
}
async function deliver(s: Session, content: string, file?: AttachmentBuilder) {
  const payload = { content, ...(file ? { files: [file] } : {}), flags: MessageFlags.Ephemeral as const, allowedMentions: { parse: [] as [] } };
  try { await s.interaction.followUp(payload); }
  catch {
    const c = await s.interaction.client.channels.fetch(s.channelId).catch(() => null);
    if (c?.isSendable()) await c.send({ ...payload, flags: undefined }).catch(() => {});
  }
}
export async function mediaStudioMessage(m: Message) {
  if (!m.inGuild() || m.author.bot || !m.attachments.size) return false;
  const k = key(m.guildId, m.channelId, m.author.id), s = sessions.get(k);
  if (!s) return false;
  if (s.expires < Date.now()) { sessions.delete(k); await deliver(s, '⌛ Seu formulário expirou. Abra o painel novamente.'); return true; }
  if (jobs.has(k)) { await deliver(s, 'Seu arquivo já está em processamento. Aguarde.'); return true; }
  if (jobs.size >= MAX_CONCURRENT_JOBS) {
    console.warn('[Media Studio] processamento recusado: limite global de ' + MAX_CONCURRENT_JOBS + ' tarefa(s) atingido.');
    await deliver(s, 'O editor está ocupado processando outro arquivo. Aguarde a conclusão e tente novamente.');
    return true;
  }
  jobs.add(k);
  const dir = await mkdtemp(join(tmpdir(), 'nyvox-media-'));
  try {
    const files = [...m.attachments.values()];
    const media = files.find(s.kind === 'video' ? videoFile : imageFile);
    if (!media) throw new RuleError(s.kind === 'video' ? 'Anexe um vídeo MP4, MOV, WEBM ou MKV.' : 'Anexe uma imagem PNG, JPG, WEBP, TIFF ou AVIF.');
    const input = join(dir, 'input' + (extname(media.name).toLowerCase() || (s.kind === 'video' ? '.mp4' : '.jpg')));
    await download(media.url, input, media.size);
    if (s.kind === 'video') {
      const music = files.find(f => f.id !== media.id && audioFile(f));
      const musicPath = music ? join(dir, 'music' + (extname(music.name).toLowerCase() || '.mp3')) : undefined;
      if (music && musicPath) await download(music.url, musicPath, music.size);
      const output = join(dir, 'nyvox-video.mp4');
      await editVideo(input, musicPath, output, s.direction + ' ' + s.objective, s.audio ?? '');
      const info = await stat(output);
      if (info.size > MAX_RESULT) throw new RuleError('O vídeo final passou de 24 MB. Use um arquivo menor ou mais curto.');
      await deliver(s, '🎬 **Vídeo processado.** Foram aplicados enquadramento, filtros visuais e tratamento de áudio conforme o briefing.\n-# Edição clássica com FFmpeg; não gera cenas novas por IA.', new AttachmentBuilder(await readFile(output), { name: 'nyvox-video.mp4' }));
    } else {
      const output = await editImage(input, join(dir, 'nyvox-image.jpg'), s.direction + ' ' + s.objective, media.name);
      const data = await readFile(output);
      if (data.length > MAX_RESULT) throw new RuleError('A imagem final passou de 24 MB. Envie uma imagem menor.');
      await deliver(s, '🖼️ **Imagem processada.** Foram aplicados enquadramento, rotação, cor e nitidez conforme o briefing.\n-# Edição clássica com Sharp; não remove objetos nem gera elementos novos por IA.', new AttachmentBuilder(data, { name: basename(output) }));
    }
  } finally {
    jobs.delete(k); sessions.delete(k);
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
  return true;
}
async function qrResult(value: string) {
  const v = clean(value);
  if (!v || v.length > 1500) throw new RuleError('Informe um link ou texto com até 1.500 caracteres.');
  const png = await QRCode.toBuffer(v, { type: 'png', width: 800, margin: 2, errorCorrectionLevel: 'H', color: { dark: '#160d2b', light: '#ffffff' } });
  const file = new AttachmentBuilder(png, { name: 'nyvox-qrcode.png' });
  const c = new ContainerBuilder().setAccentColor(PURPLE)
    .addTextDisplayComponents(txt('## ▦ QR Code gerado\nLeia o código com a câmera do celular.'))
    .addSeparatorComponents(sep())
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://nyvox-qrcode.png')))
    .addTextDisplayComponents(txt('**Conteúdo**\n' + escapeMarkdown(v.slice(0, 900)) + (v.length > 900 ? '…' : '')));
  return { components: [c], files: [file], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}
export async function mediaStudioInteraction(i: ButtonInteraction | ModalSubmitInteraction) {
  if (!i.customId.startsWith(PREFIX)) return false;
  try {
    if (!i.inGuild() || !i.channelId) throw new RuleError('Use esta ferramenta em um servidor.');
    if (i.isButton()) {
      const kind = i.customId.slice(PREFIX.length);
      if (kind !== 'video' && kind !== 'image' && kind !== 'qr') throw new RuleError('Ação inválida.');
      await i.showModal(mediaStudioModal(kind)); return true;
    }
    const kind = i.customId.slice((PREFIX + 'submit:').length);
    if (kind === 'qr') {
      await i.reply({ ...(await qrResult(i.fields.getTextInputValue('payload'))), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      return true;
    }
    if (kind !== 'video' && kind !== 'image') throw new RuleError('Ação inválida.');
    const s: Session = {
      kind, guildId: i.guildId, channelId: i.channelId, userId: i.user.id,
      objective: clean(i.fields.getTextInputValue('objective')),
      direction: clean(i.fields.getTextInputValue('direction')),
      ...(kind === 'video' ? { audio: clean(i.fields.getTextInputValue('audio')) } : {}),
      expires: Date.now() + TTL, interaction: i,
    };
    for (const [k, v] of sessions) if (v.expires < Date.now()) sessions.delete(k);
    if (sessions.size >= 100) throw new RuleError('O editor está ocupado. Tente novamente.');
    sessions.set(key(s.guildId, s.channelId, s.userId), s);
    await i.reply({ content: (kind === 'video' ? '🎬' : '🖼️') + ' Briefing salvo. Agora anexe o arquivo neste mesmo canal. Para substituir a música, envie também um arquivo de áudio na mesma mensagem. Você tem 5 minutos. Use um canal privado para não expor sua mídia.', flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    return true;
  } catch (e) {
    const message = e instanceof RuleError ? e.message : 'Não foi possível concluir esta ação.';
    if (!(e instanceof RuleError)) console.error('Media Studio:', e instanceof Error ? e.name : 'erro');
    if (i.deferred || i.replied) await i.followUp({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
    else await i.reply({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
    return true;
  }
}
