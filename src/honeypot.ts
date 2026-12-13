import {
  AttachmentBuilder,
  ChatInputCommandInteraction,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  Message,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  TextChannel,
  TextDisplayBuilder,
} from 'discord.js';

let honeypotChannelId: string | null = null;
let blockedAccountsCount = 17;

export function buildHoneypotPanel(
  blockedCount: number = blockedAccountsCount,
  bannerUrl: string = 'attachment://honeypot-banner.png'
): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(0xf59e0b)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('Honeypot — Contas Hackeadas • Self Bots • Ferramentas')
      )
    )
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

export const honeypotCommandData = new SlashCommandBuilder()
  .setName('honeypot')
  .setDescription('Configura e envia o painel de armadilha (Honeypot) neste canal')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption((opt) =>
    opt
      .setName('banner_url')
      .setDescription('URL direta da imagem do banner (opcional)')
      .setRequired(false)
  );

export async function handleHoneypotCommand(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  if (!interaction.guild || !interaction.channel?.isTextBased()) {
    await interaction.reply({
      content: '❌ Use este comando dentro de um canal de texto do servidor.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const customUrl = interaction.options.getString('banner_url');
  const files: AttachmentBuilder[] = [];
  const bannerSource = customUrl ?? 'attachment://honeypot-banner.png';

  if (!customUrl) {
    files.push(
      new AttachmentBuilder('assets/honeypot-banner.png', { name: 'honeypot-banner.png' })
    );
  }

  const container = buildHoneypotPanel(blockedAccountsCount, bannerSource);

  const sentMessage = await (interaction.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  honeypotChannelId = sentMessage.channelId;

  await interaction.reply({
    content: `✅ Painel **Honeypot** ativado em <#${honeypotChannelId}>!`,
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleHoneypotMessage(message: Message): Promise<void> {
  if (!message.guild || message.author.bot) return;
  if (!honeypotChannelId || message.channelId !== honeypotChannelId) return;

  const member = message.member;
  if (!member || member.permissions.has(PermissionFlagsBits.Administrator)) return;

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
  } catch (err) {
    console.error('[Honeypot] Falha ao aplicar softban:', err);
  }
}
