import {
  AttachmentBuilder,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  Message,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextChannel,
  TextDisplayBuilder,
} from 'discord.js';
import {ownerFor} from './owners.ts';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const STATE_FILE = process.env.HONEYPOT_STATE_PATH?.trim() || './data/honeypot-state.json';

interface HoneypotState {
  channelId: string | null;
  blockedCount: number;
  bannerUrl?: string;
}

function loadState(): HoneypotState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as Partial<HoneypotState>;
      return {
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
        blockedCount: typeof parsed.blockedCount === 'number' && parsed.blockedCount >= 0 ? parsed.blockedCount : 0,
        bannerUrl: typeof parsed.bannerUrl === 'string' ? parsed.bannerUrl : undefined,
      };
    }
  } catch (err) {
    console.error('[Honeypot] Falha ao carregar estado:', err);
  }
  return { channelId: null, blockedCount: 0, bannerUrl: undefined };
}

function saveState(state: HoneypotState): void {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[Honeypot] Falha ao salvar estado:', err);
  }
}

let state: HoneypotState = loadState();

export function buildHoneypotPanel(
  blockedCount: number = state.blockedCount,
  bannerUrl?: string
): ContainerBuilder {
  const container = new ContainerBuilder();

  if (bannerUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('ANTI-SCAM — Honeypot')
      )
    );
  }

  return container
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '-# Português (Brasil)',
          '### Não envie mensagens neste canal.',
          'Este canal é uma área de teste do sistema anti-scam. **Não envie mensagens, links, imagens ou arquivos.** Qualquer mensagem enviada por um membro comum resulta em **expulsão automática (kick)**. Bots e responsáveis autorizados pela administração são isentos.',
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
        `-# ${blockedCount} ${blockedCount === 1 ? 'expulsão registrada' : 'expulsões registradas'}`
      )
    );
}

function isImageAttachment(url: string, contentType: string | null): boolean {
  if (contentType?.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url);
}

export async function handleHoneypotPrefix(message: Message): Promise<boolean> {
  if (!message.guild || !message.member) return false;
  const match = /^\.\s*honeypot(?:\s+(https?:\/\/\S+))?\s*$/i.exec(message.content.trim());
  if (!match) return false;

  if (!ownerFor(message.author.id)) {
    await message.reply({
      content: '❌ Este comando é exclusivo dos donos do Nyvox.',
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
    const filename = `honeypot-banner.${extMatch ? extMatch[1].toLowerCase() : 'png'}`;
    files.push(new AttachmentBuilder(attachedImage.url, { name: filename }));
    bannerSource = `attachment://${filename}`;
  } else if (customUrl) {
    bannerSource = customUrl;
  } else if (existsSync('assets/honeypot-banner.png')) {
    files.push(
      new AttachmentBuilder('assets/honeypot-banner.png', { name: 'honeypot-banner.png' })
    );
    bannerSource = 'attachment://honeypot-banner.png';
  }

  const container = buildHoneypotPanel(state.blockedCount, bannerSource);

  const sentMessage = await (message.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  state.channelId = sentMessage.channelId;
  state.bannerUrl = bannerSource?.startsWith('attachment://') ? undefined : bannerSource;
  saveState(state);

  await message.reply({
    content: `✅ Painel **Honeypot** ativado em <#${state.channelId}>!`,
    allowedMentions: { parse: [] },
  });

  return true;
}

export async function handleHoneypotMessage(message: Message): Promise<boolean> {
  if (!message.guild || message.author.bot) return false;
  if (!state.channelId || message.channelId !== state.channelId) return false;

  const member = await message.guild.members.fetch({ user: message.author.id, force: true }).catch(() => null);
  if (!member || member.permissions.has(PermissionFlagsBits.Administrator) || ownerFor(member.id)) return false;

  try {
    if (!member.kickable) {
      console.warn('[Honeypot] Membro não pode ser expulso: verifique a hierarquia de cargos.');
      return true;
    }
    await member.kick('Nyvox anti-scam: mensagem enviada no canal de proteção.');
    if (message.deletable) await message.delete().catch(() => {});
    state.blockedCount += 1;
    saveState(state);
    if (message.channel.isSendable()) {
      await message.channel.send({
        content: '## 🛡️ Expulsão automática\n<@' + member.id + '> foi expulso por enviar uma mensagem no canal anti-scam.\n-# Nyvox • Sistema anti-scam',
        allowedMentions: { parse: [] },
      }).catch(() => console.warn('[Honeypot] Kick realizado, mas não foi possível publicar o registro.'));
    }
    return true;
  } catch (err) {
    console.error('[Honeypot] Falha ao executar kick:', err);
    return true;
  }
}
