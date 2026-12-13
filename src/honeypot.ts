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
import { existsSync } from 'node:fs';

let honeypotChannelId: string | null = null;
let blockedAccountsCount = 17;

export function buildHoneypotPanel(
  blockedCount: number = blockedAccountsCount,
  bannerUrl?: string
): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(0xf59e0b);

  if (bannerUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('Honeypot — Contas Hackeadas • Self Bots • Ferramentas')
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
        [
          '-# English (United States)',
          '### Do not send messages in this channel.',
          'This channel is a trap for **hacked accounts** and **selfbots**. Any message sent here results in an **automatic softban**: the account is banned and unbanned right away, and its recent messages are deleted from the entire server.',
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
        `-# ${blockedCount} contas bloqueadas • ${blockedCount} accounts blocked`
      )
    );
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

  const customUrl = match[1];
  const files: AttachmentBuilder[] = [];
  let bannerSource: string | undefined = customUrl;

  if (!customUrl && existsSync('assets/honeypot-banner.png')) {
    files.push(
      new AttachmentBuilder('assets/honeypot-banner.png', { name: 'honeypot-banner.png' })
    );
    bannerSource = 'attachment://honeypot-banner.png';
  }

  const container = buildHoneypotPanel(blockedAccountsCount, bannerSource);

  const sentMessage = await (message.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  honeypotChannelId = sentMessage.channelId;

  await message.reply({
    content: `✅ Painel **Honeypot** ativado em <#${honeypotChannelId}>!`,
    allowedMentions: { parse: [] },
  });

  return true;
}

export async function handleHoneypotMessage(message: Message): Promise<boolean> {
  if (!message.guild || message.author.bot) return false;
  if (!honeypotChannelId || message.channelId !== honeypotChannelId) return false;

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
    blockedAccountsCount += 1;
    return true;
  } catch (err) {
    console.error('[Honeypot] Falha ao aplicar softban:', err);
    return false;
  }
}
