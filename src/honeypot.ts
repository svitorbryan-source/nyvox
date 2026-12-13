import {
  ActionRowBuilder,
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

// ID do canal Honeypot (preencha após rodar o comando ou defina fixo aqui)
let honeypotChannelId: string | null = null;
let blockedAccountsCount = 17;

/**
 * Monta o painel exatamente no formato Components V2 da imagem
 */
export function buildHoneypotPanel(
  blockedCount: number = blockedAccountsCount,
  bannerUrl: string = 'attachment://honeypot-banner.png'
): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(0xf59e0b) // Dourado / Mel
    // 1. Banner no topo
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(bannerUrl)
          .setDescription('Honeypot — Contas Hackeadas • Self Bots • Ferramentas')
      )
    )
    // 2. Bloco Português (Brasil)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '-# Português (Brasil)',
          '### Não envie mensagens neste canal.',
          'Este canal é uma armadilha para **contas hackeadas** e **selfbots**. Qualquer mensagem enviada aqui resulta em **softban automático**: a conta é banida e desbanida na hora, e as mensagens recentes dela são apagadas de todo o servidor.',
        ].join('\n')
      )
    )
    // 3. Separador
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small)
    )
    // 4. Bloco English (United States)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '-# English (United States)',
          '### Do not send messages in this channel.',
          'This channel is a trap for **hacked accounts** and **selfbots**. Any message sent here results in an **automatic softban**: the account is banned and unbanned right away, and its recent messages are deleted from the entire server.',
        ].join('\n')
      )
    )
    // 5. Separador inferior
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small)
    )
    // 6. Contador discreto no rodapé
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# ${blockedCount} contas bloqueadas • ${blockedCount} accounts blocked`
      )
    );
}

/**
 * Definição do Slash Command (/honeypot)
 */
export const honeypotCommandData = new SlashCommandBuilder()
  .setName('honeypot')
  .setDescription('Configura e envia o painel de armadilha (Honeypot) neste canal')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption((opt) =>
    opt
      .setName('banner_url')
      .setDescription('URL direta da imagem do banner (opcional, caso não use arquivo local)')
      .setRequired(false)
  );

/**
 * Executa o comando /honeypot e publica o painel Components V2
 */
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
  let bannerSource = customUrl ?? 'attachment://honeypot-banner.png';

  // Se você colocar a imagem em assets/honeypot-banner.png no repositório:
  if (!customUrl) {
    files.push(new AttachmentBuilder('assets/honeypot-banner.png', { name: 'honeypot-banner.png' }));
  }

  const container = buildHoneypotPanel(blockedAccountsCount, bannerSource);

  const sentMessage = await (interaction.channel as TextChannel).send({
    components: [container],
    files,
    flags: MessageFlags.IsComponentsV2,
  });

  honeypotChannelId = sentMessage.channelId;

  await interaction.reply({
    content: `✅ Painel **Honeypot** ativado em <#${honeypotChannelId}>! Qualquer usuário comum que enviar mensagem lá receberá softban automático.`,
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Listener para aplicar o softban automático quando alguém enviar mensagem no canal Honeypot
 */
export async function handleHoneypotMessage(message: Message): Promise<void> {
  if (!message.guild || message.author.bot) return;
  if (!honeypotChannelId || message.channelId !== honeypotChannelId) return;

  const member = message.member;
  if (!member) return;

  // Ignora administradores para evitar auto-banimento acidental
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return;

  try {
    // 1. Bane apagando mensagens dos últimos 7 dias (604800 segundos)
    await message.guild.members.ban(message.author.id, {
      deleteMessageSeconds: 604800,
      reason: 'Honeypot: conta hackeada ou selfbot detectado no canal armadilha.',
    });

    // 2. Desbane imediatamente (completando o softban)
    await message.guild.members.unban(
      message.author.id,
      'Honeypot: softban automático concluído.'
    );

    blockedAccountsCount += 1;
  } catch (err) {
    console.error('[Honeypot] Falha ao aplicar softban:', err);
  }
}
