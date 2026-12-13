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
          'Este canal é uma armadilha para **contas hackeadas** e **selfbots**. Qualquer mensagem enviada aqui resulta em **softban automático**: a conta é banida e desbanida na hora, e as mensagens recentes dela são apagadas de todo o servidor.',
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
        `-# ${blockedCount} ${blockedCount === 1 ? 'conta bloqueada' : 'contas bloqueadas'}`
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

  if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
    await message.reply({
      content: '❌ Apenas administradores podem usar `.honeypot`.',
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

  const member = message.member;
  if (!member || member.permissions.has(PermissionFlagsBits.Administrator)) return false;

  try {
    await message.guild.members.ban(message.author.id, {
      deleteMessageSeconds: 604800,
      reason: 'Honeypot: conta hackeada ou selfbot detectado.',
    });
    await message.guild.members.unban(
      message.author.id,
      'Honeypot: softban automático concluído.'
    );
    state.blockedCount += 1;
    saveState(state);
    return true;
  } catch (err) {
    console.error('[Honeypot] Falha ao aplicar softban:', err);
    return false;
  }
}
