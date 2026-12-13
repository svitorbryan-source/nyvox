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
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextChannel,
  TextDisplayBuilder,
} from 'discord.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const STATE_FILE =
  process.env.PANELS_HUB_STATE_PATH?.trim() || './data/panels-hub-state.json';

const OWNER_IDS = new Set([
  '1470421990744784978',
  '808786374294896691',
  '1339727259300397178',
]);

const BTN_STATUS = 'panels_hub:btn:status';

interface PanelsHubState {
  channelId: string | null;
  bannerUrl?: string;
}

function isOwner(userId: string): boolean {
  return OWNER_IDS.has(userId);
}

function loadState(): PanelsHubState {
  try {
    if (existsSync(STATE_FILE)) {
      const parsed = JSON.parse(
        readFileSync(STATE_FILE, 'utf8')
      ) as Partial<PanelsHubState>;
      return {
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : null,
        bannerUrl: typeof parsed.bannerUrl === 'string' ? parsed.bannerUrl : undefined,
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
  state.bannerUrl = bannerSource?.startsWith('attachment://') ? undefined : bannerSource;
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
  if (interaction.customId !== BTN_STATUS) return false;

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
    readChannelId(process.env.EVENTS_STATE_PATH?.trim() || './data/events-state.json')
  );
  const suggestionsCh = fmt(
    readChannelId(
      process.env.SUGGESTIONS_STATE_PATH?.trim() || './data/suggestions-state.json'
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
