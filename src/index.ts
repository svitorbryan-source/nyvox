import { containerPayload, v2Edit } from './container-view.ts';
import {
  Client,
  Events,
  REST,
  Routes,
  GatewayIntentBits,
  Partials,
  MessageFlags,
  ActivityType,
  PermissionFlagsBits,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  escapeMarkdown,
} from 'discord.js';
import { TicketStore } from './ticket-store.ts';
import { ticketInteraction, refreshTicketPanels } from './tickets.ts';
import {
  ChangelogStore,
  autoChangelogs,
  changelogInteraction,
  manualChangelog,
} from './changelog.ts';
import { helpInteraction } from './help.ts';
import { publishBioxPromo } from './biox-promo.ts';
import { SitesStore, publishSites, projectsInteraction } from './sites.ts';
import { publishSay } from './say.ts';
import { StaffLogStore, StaffLogs } from './staff-logs.ts';
import {
  ModerationStore,
  moderationCommand,
  moderationStatus,
  banInteraction,
  quickPunishmentCommand,
} from './moderation.ts';
import { VoicePanelStore, VoicePanels } from './voice-panels.ts';
import { ChannelModStore, extraModeration } from './moderation-extra.ts';
import { Economy, RuleError } from './economy.ts';
import { execute, runCommand, embed, definitions } from './commands.ts';
import { handleHoneypotMessage, handleHoneypotPrefix } from './honeypot.ts';
import {
  handleEventsButton,
  handleEventsModal,
  handleEventsPrefix,
} from './events-panel.ts';
import {
  handleSuggestionsButton,
  handleSuggestionsModal,
  handleSuggestionsPrefix,
} from './suggestions-panel.ts';
import {
  handleShowcaseButton,
  handleShowcaseModal,
  handleShowcasePrefix,
} from './showcase-panel.ts';
import {
  handlePanelsHubButton,
  handlePanelsHubModal,
  handlePanelsHubPrefix,
  incrementUserMessageCount,
} from './panels-hub.ts';
import {
  giveawayButton,
  giveawayView,
  brandedPayload,
  brandedContainerPayload,
  giveawayUpdatePayload,
} from './views.ts';
import { serverInteraction, serverPanelPayload } from './server-tools.ts';
import { microbitPanel, microbitInteraction } from './microbit.ts';
import { automationPanel, automationInteraction } from './automation.ts';
import { cloudPanel, cloudInteraction } from './cloud.ts';
import { richPanel, richInteraction } from './rich.ts';
import { appBuilderPanel, appBuilderInteraction } from './app-builder.ts';
import { AppStore } from './app-store.ts';
import {
  startActivityServer,
  closeActivityServer,
  activityStartupDiagnostic,
  recordActivityStartupFailure,
} from './app-activity.ts';
import { syncGlobalCommands, commandErrorCode } from './command-sync.ts';
import { startHostHttp } from './host-http.ts';
import { pingText } from './ping.ts';
import { Guard, GuardStore } from './guard.ts';
import { guardWeb } from './guard-web.ts';
import type { HostHttp } from './host-http.ts';
import { dashboardOwner, dashboardUrl } from './dashboard.ts';
import { BioxLinks } from './biox.ts';
import {
  bioxAction,
  bioxModal,
  bioxCodeView,
  bioxSuccess,
  bioxMessageCode,
} from './biox-ui.ts';
import { notificationChannel } from './notification-channel.ts';
import { confirmManagement } from './management.ts';
import { authorizeGiveaway, authorizePanelPublication } from './owners.ts';
import { endTime } from './schedule.ts';
import { pollXbox } from './alerts.ts';
import { pollOffers } from './offer-sources.ts';
import { Giveaways } from './giveaways.ts';
import { parsePrefix } from './prefix.ts';
import { required } from './config.ts';
import {
  AntiScamStore,
  antiScamCommand,
  antiScamMessage,
} from './anti-scam.ts';
import {
  cleanupInvocation,
  commandReply,
  removeInvocation,
  silentCommandOwner,
  isKnownPrefixCommand,
} from './command-cleanup.ts';
import { CommunityStore } from './community-store.ts';
import { EventRequests } from './event-requests-store.ts';
import {
  eventRequestInteraction,
  eventReviewCommand,
  tickRequests,
} from './event-requests.ts';
import {
  communityCommand,
  communityInteraction,
  tickCommunity,
} from './community.ts';
import { Partnerships } from './partnerships.ts';
import { StaffRank, StaffRankStore } from './staff-rank.ts';
import {
  StaffPanelStore,
  staffPanelCommand,
  staffPanelInteraction,
} from './staff-panel.ts';
import {
  serverPanelCommand,
  recruitmentInteraction,
  RecruitmentStore,
} from './server-panels.ts';
import { staffInfoCommand, staffInfoInteraction } from './staff-information.ts';
import {
  WelcomeStore,
  welcomeCommand,
  attachWelcome,
  welcomeIntentEnabled,
} from './welcome.ts';
import { Social } from './social.ts';
import { SocialStore } from './social-store.ts';
import { StudioStore } from './studio-store.ts';
import { Studio } from './studio.ts';
import { QuestAlerts, QuestStore } from './quest-alerts.ts';
import {
  mediaStudioPanel,
  mediaStudioInteraction,
  mediaStudioMessage,
} from './media-studio.ts';
import { onClientReady } from './ready.ts';

const token = required('DISCORD_TOKEN');
const path = process.env.DATABASE_PATH?.trim() || './data/bot.sqlite';
const db = new Economy(path);
const tickets = new TicketStore(path);
tickets.disableLegacyAI();
const changelogs = new ChangelogStore(path);
const apps = new AppStore(path);
const antiScam = new AntiScamStore(path);
const community = new CommunityStore(path);
const recruitment = new RecruitmentStore(path);
const staffPanel = new StaffPanelStore(path);
const welcome = new WelcomeStore(path);
const requests = new EventRequests(path);
const communityBlocked = (g: string, c: string) =>
  antiScam.get(g) === c || Boolean(tickets.byChannel(g, c));
const guard = new Guard(new GuardStore(path), communityBlocked);
const staffLogStore = new StaffLogStore(path);
const staffLogs = new StaffLogs(staffLogStore);
const staffPanelBlocked = (g: string, c: string) =>
  communityBlocked(g, c) || staffLogStore.list(g).some((x) => x.channel === c);
const studio = new Studio(new StudioStore(path), staffPanelBlocked);
const sites = new SitesStore(path);
const questAlerts = new QuestAlerts(new QuestStore(path), staffPanelBlocked);
const moderation = new ModerationStore(path);
const staffRank = new StaffRank(
  new StaffRankStore(path),
  tickets,
  staffPanelBlocked
);
const giveaways = new Giveaways(path);
const biox = new BioxLinks(path);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    ...(welcomeIntentEnabled() ? [GatewayIntentBits.GuildMembers] : []),
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildInvites,
    ...(process.env.NYVOX_SOCIAL_PRESENCE === 'true'
      ? [GatewayIntentBits.GuildPresences]
      : []),
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.AutoModerationExecution,
  ],
  partials: [Partials.Message],
  allowedMentions: { parse: [] },
});

const channelMod = new ChannelModStore(path);
const voicePanels = new VoicePanels(new VoicePanelStore(path), communityBlocked);
const social = new Social(
  new SocialStore(path),
  staffPanelBlocked,
  (id, g, u, action) => db.audit(id, g, u, action)
);
const partnerships = new Partnerships(
  staffPanelBlocked,
  (id, g, u, action) => db.audit(id, g, u, action)
);

social.attach(client);
onClientReady(client, () => questAlerts.start(client));
voicePanels.attach(client);
staffRank.attach(client);
guard.attach(client);
staffLogs.attach(client, communityBlocked);
attachWelcome(client, welcome, communityBlocked);

let hostHttp: HostHttp | undefined;
try {
  hostHttp = await startHostHttp(() => client.isReady());
  hostHttp.setGuard(guardWeb(client, guard));
} catch (e) {
  console.error('Nyvox HTTP: ' + activityStartupDiagnostic(e));
}

onClientReady(client, (c) => {
  if (!hostHttp) {
    recordActivityStartupFailure(new Error('HTTP indisponível'));
    return;
  }
  void startActivityServer(apps, c.user.id, hostHttp).catch((e) => {
    recordActivityStartupFailure(e);
    console.error('Nyvox Activity: ' + activityStartupDiagnostic(e));
  });
});

onClientReady(client, (c) => {
  console.log(`Online como ${c.user.tag}`);
  c.user.setActivity('Spotify', { type: ActivityType.Listening });
});

onClientReady(client, async (c) => {
  if (process.env.NYVOX_REGISTER_SLASH === 'false') return;
  try {
    const rest = new REST({ version: '10' }).setToken(token);
    const body = definitions.map((d) => d.toJSON());
    await syncGlobalCommands(rest, c.user.id, body);
    const guild = process.env.DISCORD_GUILD_ID?.trim();
    if (guild && /^\d{17,20}$/.test(guild) && c.guilds.cache.has(guild)) {
      await rest.put(Routes.applicationGuildCommands(c.user.id, guild), {
        body,
      });
    }
    console.log('Slash commands sincronizados: ' + body.length);
  } catch (e) {
    console.error(
      'Falha ao sincronizar slash commands: ' +
        commandErrorCode(e) +
        '. Use npm run register.'
    );
  }
});

const managementBusy = new Set<string>();
const panelsHubId = 'nyvox:panels:';

function panelsHubPanel() {
  const c = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '## Painéis\nCentral de acesso às ferramentas do Nyvox.'
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '**1. Media Studio ·** Editor de Vídeo, Editor de Imagem, Gerar Prompt e QR Code.',
          '**2. Microbit ·** Painel de ferramentas Microbit.',
          '**3. Automation Builder ·** Criação e gerenciamento de automações.',
          '**4. Cloud ·** Ferramentas de gerenciamento Cloud.',
          '**5. Criar Servidor ·** Configuração e criação de estruturas para servidores Discord.',
        ].join('\n')
      )
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(panelsHubId + 'media')
          .setLabel('Media Studio')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(panelsHubId + 'microbit')
          .setLabel('Microbit')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(panelsHubId + 'automation')
          .setLabel('Automation Builder')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(panelsHubId + 'cloud')
          .setLabel('Cloud')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(panelsHubId + 'server')
          .setLabel('Criar Servidor')
          .setStyle(ButtonStyle.Success)
      )
    );
  return {
    components: [c],
    flags: MessageFlags.IsComponentsV2 as const,
    allowedMentions: { parse: [] as [] },
  };
}

async function panelsHubInteraction(
  i: import('discord.js').ButtonInteraction
) {
  if (!i.customId.startsWith(panelsHubId)) return false;
  try {
    if (!i.inGuild()) throw new RuleError('Use este painel em um servidor.');
    authorizePanelPublication(
      i.user.id,
      i.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false,
      i.guild?.ownerId === i.user.id
    );
    const attach =
      i.appPermissions?.has(PermissionFlagsBits.AttachFiles) ?? false;
    const kind = i.customId.slice(panelsHubId.length);
    const panel =
      kind === 'media'
        ? mediaStudioPanel()
        : kind === 'microbit'
          ? microbitPanel(attach)
          : kind === 'automation'
            ? automationPanel(attach)
            : kind === 'cloud'
              ? cloudPanel(attach)
              : kind === 'server'
                ? serverPanelPayload(attach)
                : null;
    if (!panel) throw new RuleError('Painel inválido.');
    await i.reply({
      ...panel,
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
  } catch (e) {
    await i
      .reply({
        content:
          e instanceof RuleError
            ? e.message
            : 'Não foi possível abrir este painel.',
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      })
      .catch(() => {});
  }
  return true;
}

client.on(Events.InteractionCreate, async (i) => {
  if (i.isButton() && (await panelsHubInteraction(i))) return;
  if (i.isButton() && (await handleEventsButton(i))) return;
  if (i.isModalSubmit() && (await handleEventsModal(i))) return;
  if (i.isButton() && (await handleSuggestionsButton(i))) return;
  if (i.isModalSubmit() && (await handleSuggestionsModal(i))) return;
  if (i.isButton() && (await handleShowcaseButton(i))) return;
  if (i.isModalSubmit() && (await handleShowcaseModal(i))) return;
  if (i.isButton() && (await handlePanelsHubButton(i))) return;
  if (i.isModalSubmit() && (await handlePanelsHubModal(i))) return;
  if ((i.isButton() || i.isModalSubmit()) && (await mediaStudioInteraction(i)))
    return;
  if (await studio.interaction(i)) return;
  if (await projectsInteraction(i, sites, staffPanelBlocked)) return;
  if (i.isButton() && (await staffInfoInteraction(i, staffPanelBlocked))) return;
  if (await partnerships.interaction(i)) return;
  if (await social.interaction(i)) return;
  if (
    i.isStringSelectMenu() &&
    (await staffPanelInteraction(i, staffPanel, staffPanelBlocked))
  )
    return;
  if (i.isButton() && (await banInteraction(i, moderation, staffLogs))) return;
  if (
    (i.isButton() || i.isModalSubmit() || i.isStringSelectMenu()) &&
    (await voicePanels.interaction(i))
  )
    return;
  if (
    (i.isButton() || i.isModalSubmit()) &&
    (await eventRequestInteraction(i, requests, community, db, communityBlocked))
  )
    return;
  if (
    (i.isButton() || i.isModalSubmit()) &&
    (await communityInteraction(i, community, db, communityBlocked))
  )
    return;
  if (await helpInteraction(i)) return;
  if (
    (i.isButton() || i.isModalSubmit()) &&
    (await recruitmentInteraction(i, communityBlocked, recruitment))
  )
    return;
  if (await ticketInteraction(i, tickets, staffLogs)) return;
  if (i.isChatInputCommand() && (await staffLogs.interaction(i))) return;
  if (i.isChatInputCommand() && (await changelogInteraction(i, changelogs)))
    return;
  if (
    (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) &&
    (await appBuilderInteraction(i, apps))
  )
    return;
  if ((i.isButton() || i.isModalSubmit()) && (await richInteraction(i))) return;
  if (
    (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) &&
    (await cloudInteraction(i))
  )
    return;
  if (
    (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) &&
    (await automationInteraction(i))
  )
    return;
  if ((i.isButton() || i.isModalSubmit()) && (await microbitInteraction(i)))
    return;
  if (
    (i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) &&
    (await serverInteraction(i))
  )
    return;

  if (i.isButton() && i.customId.startsWith('nyvox:dashboard:')) {
    try {
      dashboardOwner(i.customId, i.user.id);
      if (!i.guildId) throw new RuleError('Use .dashboard em um servidor.');
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      let profile: string | undefined;
      try {
        profile = (await biox.profile(i.user.id))?.username;
      } catch {}
      const url = dashboardUrl(db, i.guildId, i.user.id, profile);
      await i.editReply({
        embeds: [
          embed(
            '💜 Painel disponível',
            'Cópia de consulta dos seus dados deste servidor, válida por 10 minutos. Não compartilhe o link. Para atualizar, use .dashboard novamente.'
          ),
        ],
        components: [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setURL(url)
              .setLabel('Visualizar painel')
              .setStyle(ButtonStyle.Link)
          ),
        ],
        allowedMentions: { parse: [] },
      });
    } catch (e) {
      const content =
        e instanceof RuleError
          ? e.message
          : 'Não foi possível abrir o painel.';
      if (i.deferred || i.replied)
        await i.editReply({ content, components: [] }).catch(() => {});
      else
        await i
          .reply({ content, flags: MessageFlags.Ephemeral })
          .catch(() => {});
    }
    return;
  }

  if (
    (i.isButton() || i.isModalSubmit()) &&
    i.customId.startsWith('nyvox:biox:')
  ) {
    try {
      if (!i.inGuild()) throw new RuleError('Use .vincular em um servidor.');
      const { action, username } = bioxAction(i.customId, i.user.id);
      if (i.isButton() && action === 'start' && !username) {
        await i.showModal(bioxModal(i.user.id));
        return;
      }
      if (
        (i.isModalSubmit() && action !== 'modal') ||
        (i.isButton() && action === 'modal')
      )
        throw new RuleError('Ação inválida.');
      if (action === 'copy') {
        if (
          !i.isButton() ||
          i.message.author.id !== client.user?.id ||
          !i.message.flags.has(MessageFlags.Ephemeral)
        )
          throw new RuleError('Abra seu código privado com .vincular.');
        const code = biox.copyCode(i.user.id, bioxMessageCode(i.message));
        await i.reply({
          content: code,
          flags: MessageFlags.Ephemeral,
          allowedMentions: { parse: [] },
        });
        return;
      }
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      if (action === 'confirm') {
        const p = await biox.confirm(i.user.id);
        await i.editReply(v2Edit(containerPayload([bioxSuccess(p)])));
      } else {
        const name = i.isModalSubmit()
          ? i.fields.getTextInputValue('username').trim().toLowerCase()
          : username!;
        const p = await biox.begin(i.user.id, name);
        await i.editReply(v2Edit(bioxCodeView(i.user.id, p)));
      }
    } catch (e) {
      const content =
        e instanceof RuleError
          ? e.message
          : 'Não foi possível concluir a vinculação. Tente novamente.';
      if (!(e instanceof RuleError))
        console.error(
          'Falha no painel BioX:',
          e instanceof Error ? e.name : 'Erro'
        );
      if (i.deferred || i.replied)
        await i
          .editReply(
            v2Edit(containerPayload([embed('Não foi possível concluir', content)]))
          )
          .catch(() => {});
      else
        await i
          .reply({
            ...containerPayload([embed('Não foi possível concluir', content)]),
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          })
          .catch(() => {});
    }
    return;
  }

  if (i.isStringSelectMenu() && i.customId.startsWith('nyvox:manage:')) {
    try {
      authorizeGiveaway(i.user.id);
      const [, , action, owner] = i.customId.split(':');
      if (
        owner !== i.user.id ||
        !i.guildId ||
        (action !== 'encerrar' && action !== 'resortear')
      )
        throw new RuleError('Abra seu próprio menu de sorteios.');
      const id = i.values[0],
        row = giveaways.get(i.guildId, id);
      if (
        !row ||
        (action === 'encerrar'
          ? !giveaways.active(i.guildId).some((r) => r.id === id)
          : !giveaways.rerollable(i.guildId).some((r) => r.id === id))
      )
        throw new RuleError(
          'Este sorteio não está mais disponível para essa ação.'
        );
      await i.update({
        embeds: [
          embed(
            'Confirmar ação',
            action === 'encerrar'
              ? 'Encerrar este sorteio agora?'
              : 'Substituir um dos vencedores por um participante que nunca venceu?'
          ).addFields({ name: 'Prêmio', value: row.prize }),
        ],
        components: [confirmManagement(action, owner, id)],
        allowedMentions: { parse: [] },
      });
    } catch (e) {
      await i
        .reply({
          content:
            e instanceof RuleError
              ? e.message
              : 'Não foi possível abrir o sorteio.',
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    }
    return;
  }

  if (
    i.isButton() &&
    (i.customId.startsWith('nyvox:confirm:') ||
      i.customId.startsWith('nyvox:cancel:'))
  ) {
    try {
      authorizeGiveaway(i.user.id);
      if (!i.guildId) throw new RuleError('Use em um servidor.');
      const parts = i.customId.split(':');
      if (parts[1] === 'cancel') {
        if (parts[2] !== i.user.id)
          throw new RuleError('Este menu pertence a outro usuário.');
        await i.update({
          embeds: [embed('Ação cancelada', 'Nenhum sorteio foi alterado.')],
          components: [],
        });
        return;
      }
      const action = parts[2],
        owner = parts[3],
        id = parts[4];
      if (
        owner !== i.user.id ||
        !/^\d{17,20}$/.test(id ?? '') ||
        (action !== 'encerrar' && action !== 'resortear')
      )
        throw new RuleError('Ação inválida.');
      if (i.message.components.length === 0)
        throw new RuleError('Este menu já foi utilizado.');
      const key = i.message.id;
      if (managementBusy.has(key))
        throw new RuleError('Esta ação já está em processamento.');
      managementBusy.add(key);
      try {
        await i.update({
          embeds: [embed('Processando', 'Aplicando ação ao sorteio.')],
          components: [],
        });
        if (action === 'encerrar') {
          giveaways.endEarly(i.guildId, id);
          db.audit(i.id, i.guildId, i.user.id, 'Encerramento antecipado');
          await i.editReply({
            embeds: [
              embed(
                '🎊 Sorteio',
                'Encerramento solicitado. O resultado será anunciado automaticamente.'
              ),
            ],
          });
          void settleGiveaways();
        } else {
          const winner = giveaways.reroll(i.guildId, id);
          db.audit(i.id, i.guildId, i.user.id, 'Novo vencedor');
          await i.editReply({
            embeds: [
              embed(
                '🏆 Novo vencedor',
                'Sorteio ' +
                  id +
                  '\n<@' +
                  winner +
                  '>\nVencedores atuais: ' +
                  giveaways
                    .winners(i.guildId, id)
                    .map((x) => '<@' + x + '>')
                    .join(', ')
              ),
            ],
            allowedMentions: { parse: [] },
          });
        }
      } finally {
        managementBusy.delete(key);
      }
    } catch (e) {
      const content =
        e instanceof RuleError
          ? e.message
          : 'Não foi possível concluir a ação.';
      if (i.replied)
        await i
          .editReply({
            embeds: [embed('Não foi possível concluir', content)],
            components: [],
          })
          .catch(() => {});
      else
        await i
          .reply({ content, flags: MessageFlags.Ephemeral })
          .catch(() => {});
    }
    return;
  }

  if (i.isButton() && i.customId === 'nyvox:create') {
    try {
      authorizeGiveaway(i.user.id);
      if (!i.guildId || !i.channelId)
        throw new RuleError('Use em um canal do servidor.');
      const field = (
        id: string,
        label: string,
        placeholder: string,
        max: number
      ) =>
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId(id)
            .setLabel(label)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder(placeholder)
            .setMaxLength(max)
            .setRequired(true)
        );
      await i.showModal(
        new ModalBuilder()
          .setCustomId('nyvox:giveaway')
          .setTitle('Configurar sorteio')
          .addComponents(
            field('prize', 'Prêmio', 'Badge especial', 100),
            field('time', 'Duração ou horário (Brasília)', '2h ou 21:30', 12),
            field('winners', 'Quantidade de vencedores', '1 a 10', 2)
          )
      );
    } catch (e) {
      await i
        .reply({
          content:
            e instanceof RuleError
              ? e.message
              : 'Não foi possível abrir o formulário.',
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    }
    return;
  }

  if (i.isModalSubmit() && i.customId === 'nyvox:giveaway') {
    try {
      authorizeGiveaway(i.user.id);
      if (!i.guildId || !i.channelId)
        throw new RuleError('Use em um canal do servidor.');
      const now = Date.now(),
        w = Number(i.fields.getTextInputValue('winners'));
      const row = giveaways.createAt(
        i.guildId,
        i.channelId,
        i.user.id,
        i.id,
        i.fields.getTextInputValue('prize'),
        endTime(i.fields.getTextInputValue('time'), now),
        now,
        w
      );
      const result = giveawayView(row, 0, [], w);
      await i.reply(
        brandedContainerPayload(
          result,
          i.appPermissions?.has(PermissionFlagsBits.AttachFiles) ?? false,
          [giveawayButton(row.id)]
        )
      );
      const message = await i.fetchReply();
      giveaways.attach(row.id, message.id);
      db.audit(i.id, i.guildId, i.user.id, 'Sorteio criado');
    } catch (e) {
      if (!i.replied)
        await i
          .reply({
            content:
              e instanceof RuleError
                ? e.message
                : 'Não foi possível criar o sorteio.',
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => {});
    }
    return;
  }

  if (i.isButton() && i.customId.startsWith('nyvox:join:')) {
    try {
      if (!i.guildId || i.user.bot)
        throw new RuleError('Participação inválida.');
      const id = i.customId.slice('nyvox:join:'.length);
      if (!/^\d{17,20}$/.test(id)) throw new RuleError('Sorteio inválido.');
      const row = giveaways.get(i.guildId, id);
      if (!row)
        throw new RuleError('Este sorteio não está disponível neste servidor.');
      const n = giveaways.join(i.guildId, id, i.user.id);
      await i.reply({
        ...containerPayload([
          embed(
            '✅ Participação confirmada',
            'Você está concorrendo! Total de participantes: **' + n + '**.'),
        ]),
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
      });
      void refreshGiveaway(i.guildId, id);
    } catch (e) {
      if (!i.replied)
        await i
          .reply({
            content:
              e instanceof RuleError
                ? e.message
                : 'Não foi possível participar. Tente novamente.',
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
          })
          .catch(() => {});
    }
    return;
  }

  if (!i.isChatInputCommand()) return;

  try {
    if (i.commandName === 'criarservidor') {
      if (!i.inGuild()) throw new RuleError('Use este comando em um servidor.');
      authorizePanelPublication(
        i.user.id,
        i.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false,
        i.guild?.ownerId === i.user.id
      );
      if (!i.channel?.isSendable()) throw new RuleError('Canal incompatível.');
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      await i.channel.send(
        serverPanelPayload(
          i.appPermissions?.has(PermissionFlagsBits.AttachFiles) ?? false
        )
      );
      await i.deleteReply().catch(() => {});
      return;
    }
    await execute(i, db, giveaways, biox);
  } catch (e) {
    if (!(e instanceof RuleError))
      console.error(
        'Falha no comando:',
        i.commandName,
        e instanceof Error ? e.name : 'Erro'
      );
    try {
      const content =
        e instanceof RuleError
          ? e.message
          : 'Não foi possível concluir o comando. Tente novamente.';
      if (
        i.deferred &&
        !i.replied &&
        ['biox', 'vincular', 'desvincular', 'criarservidor'].includes(
          i.commandName
        )
      )
        await i.editReply({ embeds: [embed('Não foi possível concluir', content)] });
      else if (i.replied || i.deferred)
        await i.followUp({
          embeds: [embed('Não foi possível concluir', content)],
          flags: MessageFlags.Ephemeral,
        });
      else
        await i.reply({
          embeds: [embed('Não foi possível concluir', content)],
          flags: MessageFlags.Ephemeral,
        });
    } catch {
      console.error('Não foi possível responder à interação.');
    }
  }
});

client.on(Events.MessageCreate, async (m) => {
  if (!m.inGuild() || m.author.bot || m.webhookId || m.system) return;
  try {
    incrementUserMessageCount(m.author.id);
  } catch {
    console.warn('Painéis: falha ao registrar mensagem.');
  }
  try {
    if (await mediaStudioMessage(m)) return;
  } catch (e) {
    console.error(
      'Nyvox Media Studio:',
      e instanceof Error ? e.name : 'erro'
    );
    return;
  }
  try {
    if (await handlePanelsHubPrefix(m)) return;
  } catch {
    console.warn('Painéis: falha ao executar comando.');
  }

  if (/^\.\s*painéis\s*$/i.test(m.content)) {
    try {
      authorizePanelPublication(
        m.author.id,
        m.member?.permissions.has(PermissionFlagsBits.ManageGuild) ?? false,
        m.guild?.ownerId === m.author.id
      );
      if (!m.channel.isSendable()) throw new RuleError('Canal incompatível.');
      await m.channel.send(panelsHubPanel());
      await removeInvocation(m);
    } catch (e) {
      const message =
        e instanceof RuleError
          ? e.message
          : 'Não foi possível publicar a central de painéis.';
      if (m.channel.isSendable())
        await m.channel
          .send({ content: message, allowedMentions: { parse: [] } })
          .catch(() => {});
    }
    return;
  }

  const panelCommand =
    /^\.\s*(microbit|criarservidor|automation|cloud|rich|appbuilder|painel|videoai)(?:\s|$)/i.exec(
      m.content
    );
  if (panelCommand) {
    try {
      authorizePanelPublication(
        m.author.id,
        m.member?.permissions.has(PermissionFlagsBits.ManageGuild) ?? false,
        m.guild?.ownerId === m.author.id
      );
      if (
        !/^\.\s*(?:microbit|criarservidor|automation|cloud|rich|appbuilder|painel|videoai)\s*$/i.test(
          m.content
        )
      )
        throw new RuleError(
          'Use .' + panelCommand[1].toLowerCase() + ' sem argumentos.'
        );
      if (!m.channel.isSendable()) throw new RuleError('Canal incompatível.');
      const attach =
        m.channel.permissionsFor(client.user!.id)?.has(
          PermissionFlagsBits.AttachFiles
        ) ?? false;
      const kind = panelCommand[1].toLowerCase();
      await m.channel.send(
        kind === 'painel' || kind === 'videoai'
          ? mediaStudioPanel()
          : kind === 'appbuilder'
            ? appBuilderPanel(attach)
            : kind === 'rich'
              ? richPanel(attach)
              : kind === 'cloud'
                ? cloudPanel(attach)
                : kind === 'automation'
                  ? automationPanel(attach)
                  : kind === 'microbit'
                    ? microbitPanel(attach)
                    : serverPanelPayload(attach)
      );
      if (!(await removeInvocation(m))) {
        await m.channel.send({
          content:
            'Painel publicado. Não consegui apagar a mensagem do comando; apague-a manualmente.',
          allowedMentions: { parse: [] },
        });
      }
    } catch (e) {
      if (!(e instanceof RuleError))
        console.error(
          'Falha ao publicar painel:',
          e instanceof Error ? e.name : 'Erro'
        );
      const message =
        e instanceof RuleError
          ? e.message
          : 'Não foi possível publicar o painel. Verifique as permissões do bot e os logs.';
      if (m.channel.isSendable())
        await m.channel
          .send({ content: message, allowedMentions: { parse: [] } })
          .catch(() => {});
      else
        await m.author
          .send({ content: message, allowedMentions: { parse: [] } })
          .catch(() => {});
    }
    return;
  }

  try {
    if (await handleHoneypotMessage(m)) return;
  } catch {
    console.warn('Honeypot: falha ao verificar mensagem.');
  }
  try {
    if (await handleHoneypotPrefix(m)) return;
  } catch {
    console.warn('Honeypot: falha ao executar comando.');
  }
  try {
    if (await handleEventsPrefix(m)) return;
  } catch {
    console.warn('Eventos: falha ao executar comando.');
  }
  try {
    if (await handleSuggestionsPrefix(m)) return;
  } catch {
    console.warn('Sugestões: falha ao executar comando.');
  }
  try {
    if (await handleShowcasePrefix(m)) return;
  } catch {
    console.warn('Showcase: falha ao executar comando.');
  }
  try {
    if (await antiScamMessage(m, antiScam)) return;
  } catch {
    console.error('Nyvox anti-scam: falha de processamento.');
    return;
  }
  try {
    if (await antiScamCommand(m, antiScam)) {
      await cleanupInvocation(m);
      return;
    }
  } catch {
    console.error('Nyvox anti-scam: falha de processamento.');
    return;
  }
  try {
    if (await guard.filter(m)) return;
  } catch {
    console.warn('Nyvox Guard: falha ao verificar mensagem.');
  }
  try {
    staffRank.observe(m);
  } catch {
    console.error('Falha ao registrar atividade da staff.');
  }
  if (m.content.startsWith('.')) {
    if (await moderationStatus(m)) return;
    if (await quickPunishmentCommand(m, moderation)) return;
    if (await moderationCommand(m, moderation, staffLogs)) return;
  }
  if (tickets.byChannel(m.guildId, m.channelId)) return;
  try {
    await social.observe(m);
  } catch {
    console.warn('Nyvox Social: falha ao registrar mensagem.');
  }
  if (!m.content.startsWith('.')) {
    try {
      if (m.content.trim().length >= 5) db.activity(m.guildId, m.author.id);
    } catch {
      console.error('Falha ao registrar atividade.');
    }
    
