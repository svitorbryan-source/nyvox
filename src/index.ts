import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname } from 'node:path';
import { containerPayload, v2Edit } from './container-view.ts';
import {
  Client,
  Guild,
  ChannelType,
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
  escapeMarkdown,
} from 'discord.js';
import { TicketStore } from './ticket-store.ts';
import { ticketInteraction, refreshTicketPanels, ticketPanelPrefix, provisionTicketPanel } from './tickets.ts';
import {
  ChangelogStore,
  autoChangelogs,
  changelogInteraction,
  manualChangelog,
} from './changelog.ts';
import { helpInteraction } from './help.ts';
import { publishBioxPromo } from './biox-promo.ts';
import { SitesStore, publishSites, projectsInteraction, refreshSitesPanels } from './sites.ts';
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
  refreshEventsPanel,
  restoreEventsPanelLocation,
} from './events-panel.ts';
import {
  handleSuggestionsButton,
  handleSuggestionsModal,
  handleSuggestionsPrefix,
  refreshSuggestionsPanel,
  restoreSuggestionsPanelLocation,
} from './suggestions-panel.ts';
import {
  handleShowcaseButton,
  handleShowcaseModal,
  handleShowcasePrefix,
  refreshShowcasePanel,
  restoreShowcasePanelLocation,
} from './showcase-panel.ts';
import {
  handlePanelsHubButton,
  handlePanelsHubModal,
  handlePanelsHubPrefix,
  refreshPanelsHub,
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
import { automationPanel, automationInteraction, automationMemberJoin, automationMessage } from './automation.ts';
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
  refreshCommunityPanels,
} from './community.ts';
import { Partnerships } from './partnerships.ts';
import { StaffRank, StaffRankStore } from './staff-rank.ts';
import {
  StaffPanelStore,
  staffPanelCommand,
  staffPanelInteraction,
  refreshStaffPanels,
} from './staff-panel.ts';
import {
  serverPanelCommand,
  recruitmentInteraction,
  RecruitmentStore,
  refreshRecruitmentPanels,
} from './server-panels.ts';
import { staffInfoCommand, staffInfoInteraction, StaffInfoStore, refreshStaffInfoPanels } from './staff-information.ts';
import {
  WelcomeStore,
  welcomeCommand,
  attachWelcome,
  welcomeIntentEnabled,
} from './welcome.ts';
import { Social } from './social.ts';
import { SocialStore } from './social-store.ts';
import { StudioStore } from './studio-store.ts';
import { Studio, toolsPanel } from './studio.ts';
import { QuestAlerts, QuestStore } from './quest-alerts.ts';
import {
  mediaStudioPanel,
  mediaStudioInteraction,
  mediaStudioMessage,
} from './media-studio.ts';
import { onClientReady } from './ready.ts';
import { formatLoginFailure } from './login-diagnostics.ts';
import { ToolPanelStore, type ToolPanelKind } from './panel-registry.ts';

const token = required('DISCORD_TOKEN');
const path = process.env.DATABASE_PATH?.trim() || '/app/data/bot.sqlite';
mkdirSync(dirname(path), { recursive: true });
console.log('Banco de dados Nyvox: '+path);
function configuredChannels(guildId:string):Array<{table:string;channel:string}>{
 const scan=new DatabaseSync(path,{readOnly:true});
 try{
  const tables=scan.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as Array<{name:string}>;
  const found=new Map<string,string>();
  const add=(value:unknown,source:string)=>{
   if(typeof value==='string'&&/^\d{17,20}$/.test(value))found.set(value,source);
  };
  for(const {name} of tables){
   if(!/^[a-zA-Z0-9_]+$/.test(name))continue;
   const cols=scan.prepare("PRAGMA table_info("+name+")").all() as Array<{name:string}>;
   const normalized=(value:string)=>value.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase().replace(/[^a-z0-9]/g,'');
   const guildCol=cols.find(x=>['guild','guildid','server','serverid'].includes(normalized(x.name)));
   if(!guildCol)continue;
   const channelCols=cols.filter(x=>{
    const key=normalized(x.name);
    return key==='channel'||key==='channelid'||key==='panel'||key==='panelchannel'||key==='panelchannelid'||key==='logchannel'||key==='voicechannel'||key==='lobby'||key==='lobbychannel'||key==='rankchannel'||key==='alertchannel'||key==='destinationchannel'||key==='reviewchannel'||key==='category'||key==='categoryid';
   });
   for(const col of channelCols){
    const rows=scan.prepare('SELECT DISTINCT "'+col.name+'" AS channel FROM "'+name+'" WHERE "'+guildCol.name+'"=?').all(guildId) as Array<{channel:unknown}>;
    for(const row of rows)add(row.channel,name+'.'+col.name);
   }
   if(cols.some(x=>normalized(x.name)==='key')&&cols.some(x=>normalized(x.name)==='value')){
    const keyCol=cols.find(x=>normalized(x.name)==='key')!.name,valueCol=cols.find(x=>normalized(x.name)==='value')!.name;
    const rows=scan.prepare('SELECT "'+keyCol+'" AS config_key,"'+valueCol+'" AS config_value FROM "'+name+'" WHERE "'+guildCol.name+'"=?').all(guildId) as Array<{config_key:string;config_value:string}>;
    for(const row of rows){
     if(!/panel|channel|review|welcome|staff|event|showcase|suggest/i.test(row.config_key))continue;
     try{
      const parsed=JSON.parse(row.config_value);
      const walk=(value:unknown,key=''):void=>{
       if(Array.isArray(value)){for(const item of value)walk(item,key);return;}
       if(value&&typeof value==='object'){for(const [childKey,child] of Object.entries(value))walk(child,childKey);return;}
       if(/channel|lobby|destination|panel/i.test(key))add(value,name+'.'+row.config_key);
      };
      walk(parsed);
     }catch{}
    }
   }
  }
  return [...found].map(([channel,table])=>({channel,table}));
 }finally{scan.close();}
}
const db = new Economy(path);
const tickets = new TicketStore(path);
tickets.disableLegacyAI();
const changelogs = new ChangelogStore(path);
const apps = new AppStore(path);
const antiScam = new AntiScamStore(path);
const community = new CommunityStore(path);
const recruitment = new RecruitmentStore(path);
const staffPanel = new StaffPanelStore(path);
const staffInfo = new StaffInfoStore(path);
const toolPanels = new ToolPanelStore(path);
const migratedToolPanelGuilds = new Set<string>();
const welcome = new WelcomeStore(path);
const requests = new EventRequests(path);
const communityBlocked = (g: string, c: string) =>
  antiScam.get(g) === c || Boolean(tickets.byChannel(g, c));
const guard = new Guard(new GuardStore(path), communityBlocked);
const staffLogStore = new StaffLogStore(path);
const staffLogs = new StaffLogs(staffLogStore);
const staffPanelBlocked = (g: string, c: string) =>
  communityBlocked(g, c) || staffLogStore.list(g).some((x) => x.channel === c);
const studio = new Studio(new StudioStore(path), staffPanelBlocked, toolPanels);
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
const voiceStore = new VoicePanelStore(path);
const voicePanels = new VoicePanels(voiceStore, communityBlocked);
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

const provisionConfiguredPanels=async()=>{
 const guildId='1575287195760197742';
 try{
  const ticket=await provisionTicketPanel(client,tickets,guildId,'1575312228264058931','1581935344809545809','1575312394832318524');
  console.log('Nyvox: Tickets provisionado; mensagem '+ticket.messageId+'; antiga removida='+ticket.oldRemoved);
 }catch(e){console.error('Nyvox: falha ao provisionar Tickets: '+(e instanceof Error?e.message:'erro'));}
 try{
  const temp=await voicePanels.provisionTempPanel(client,guildId,'1579598184907276310','1575312264586858637','1579595746003521636');
  console.log('Nyvox: TempVoice provisionado; mensagem '+temp.messageId+'; antiga removida='+temp.oldRemoved);
 }catch(e){console.error('Nyvox: falha ao provisionar TempVoice: '+(e instanceof Error?e.message:'erro'));}
};
onClientReady(client,()=>{void provisionConfiguredPanels().then(()=>refreshBannerPanels());});

voicePanels.attach(client);
staffRank.attach(client);
guard.attach(client);
staffLogs.attach(client, communityBlocked);
attachWelcome(client, welcome, communityBlocked);

let hostHttp: HostHttp | undefined;
try {
  hostHttp = await startHostHttp(() => client.isReady() && Number.isFinite(client.ws.ping) && client.ws.ping >= 0);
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
  const rest = new REST({ version: '10' }).setToken(token);
  const body = definitions.map((d) => d.toJSON());

  try {
    await syncGlobalCommands(rest, c.user.id, body);
    console.log('Slash commands globais sincronizados: ' + body.length);
  } catch (e) {
    console.error(
      'Falha ao sincronizar slash commands globais: ' + commandErrorCode(e)
    );
  }

  const guild = process.env.DISCORD_GUILD_ID?.trim();
  if (!guild) {
    console.warn(
      'DISCORD_GUILD_ID não configurado; os comandos serão publicados apenas globalmente.'
    );
    return;
  }
  if (!/^\d{17,20}$/.test(guild)) {
    console.error('DISCORD_GUILD_ID inválido; sincronização imediata do servidor ignorada.');
    return;
  }

  try {
    await rest.put(Routes.applicationGuildCommands(c.user.id, guild), {
      body,
    });
    console.log(
      'Slash commands do servidor sincronizados: ' + body.length + ' (guild ' + guild + ').'
    );
  } catch (e) {
    console.error(
      'Falha ao sincronizar slash commands do servidor: ' + commandErrorCode(e)
    );
  }
});

client.on(Events.GuildMemberAdd, async (member) => { await automationMemberJoin(member); });

const managementBusy = new Set<string>();

client.on(Events.InteractionCreate, async (i) => {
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

type LegacyPanelRecoveryResult = { summary: string; backup?: string };

async function restoreKnownLegacyPanels(guild: Guild): Promise<LegacyPanelRecoveryResult> {
  const guildId = guild.id;
  if (guildId !== '1575287195760197742') throw new RuleError('Este conjunto de IDs pertence ao servidor Vexora configurado.');
  const me = guild.members.me ?? await guild.members.fetchMe();
  const known = [
    { name: 'Vagas', channel: '1579329178887659630', message: '1581935007646220338', markers: ['nyvox:recruit:open:1575312419247362048'] },
    { name: 'Central da Staff', channel: '1579608436524580864', message: '1581934603265122327', markers: ['nyvox:staff:commands'] },
    { name: 'Informações Staff', channel: '1577118877408694343', message: '1581809831948451921', markers: ['nyvox:staffinfo:punicoes', 'nyvox:staffinfo:cargos'] },
    { name: 'Rank Voice', channel: '1579596110173970627', message: '1581925539633959037', markers: ['call rank'] },
    { name: 'Eventos', channel: '1579242522008363008', message: '1581523029735776266', markers: ['nyvox:eventreq:open', 'nyvox:eventreq:mine', 'nyvox:community:active', 'nyvox:community:agenda'] },
    { name: 'Sugestões', channel: '1579242478236864633', message: '1581522863788269782', markers: ['nyvox:community:open:sugestoes', 'nyvox:community:browse:sugestoes'] },
    { name: 'Showcase', channel: '1579242362700308540', message: '1581840766387486762', markers: ['nyvox:community:open:showcase', 'nyvox:community:browse:showcase'] },
    { name: 'Feedbacks', channel: '1580005434629292213', message: '1580012378442178692', markers: ['social:review:1', 'social:review:2', 'social:review:3', 'social:review:4', 'social:review:5'] },
  ] as const;
  const verified = new Map<string, { channel: string; message: string }>();
  const failures: string[] = [];
  for (const item of known) {
    try {
      const channel = await guild.channels.fetch(item.channel, { force: true });
      if (channel?.type !== ChannelType.GuildText) { failures.push(item.name + ': canal não confirmado'); continue; }
      const permissions = channel.permissionsFor(me);
      if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) {
        failures.push(item.name + ': sem permissão de leitura'); continue;
      }
      const message = await channel.messages.fetch(item.message);
      if (message.author.id !== client.user?.id) { failures.push(item.name + ': autor diferente do Nyvox'); continue; }
      const raw = JSON.stringify(message.components.map(component => component.toJSON())).toLowerCase();
      const legacyEventsPanel = item.name === 'Eventos' && raw.includes('events:btn:request');
      if (!legacyEventsPanel && !item.markers.every(marker => raw.includes(marker.toLowerCase()))) {
        failures.push(item.name + ': componentes não correspondem'); continue;
      }
      verified.set(item.name, { channel: channel.id, message: message.id });
    } catch {
      failures.push(item.name + ': mensagem indisponível');
    }
  }
  if (!verified.size) return { summary: 'Nenhum painel foi validado. O banco não foi alterado. Motivos: ' + failures.join('; ') };

  const backup = path + '.before-panel-recovery-' + Date.now() + '.bak';
  const backupDb = new DatabaseSync(path);
  try {
    backupDb.exec('VACUUM INTO ' + "'" + backup.replace(/'/g, "''") + "'");
  } finally {
    backupDb.close();
  }

  const restored: string[] = [];
  const skipped: string[] = [];
  const add = (name: string, action: () => void) => {
    try { action(); restored.push(name); }
    catch { skipped.push(name + ': erro ao salvar configuração'); }
  };
  const vagas = verified.get('Vagas');
  if (vagas) {
    const destination = await guild.channels.fetch('1575312419247362048', { force: true }).catch(() => null);
    if (destination?.type !== ChannelType.GuildText) skipped.push('Vagas: canal de candidaturas não confirmado');
    else if (recruitment.get(guildId)) skipped.push('Vagas: configuração existente preservada');
    else add('Vagas', () => recruitment.configure(guildId, vagas.channel, vagas.message, destination.id, true));
  }
  const staff = verified.get('Central da Staff');
  if (staff) {
    if (staffPanel.get(guildId)) skipped.push('Central da Staff: configuração existente preservada');
    else add('Central da Staff', () => staffPanel.save(guildId, staff.channel, staff.message));
  }
  const info = verified.get('Informações Staff');
  if (info) {
    if (staffInfo.get(guildId)) skipped.push('Informações Staff: configuração existente preservada');
    else add('Informações Staff', () => staffInfo.set(guildId, info.channel, info.message));
  }
  const rank = verified.get('Rank Voice');
  if (rank) {
    const cfg = voiceStore.config(guildId);
    if (cfg?.rankChannel || cfg?.rankMessage) skipped.push('Rank Voice: configuração existente preservada');
    else add('Rank Voice', () => voiceStore.rank(guildId, rank.channel, rank.message));
  }
  const communityPanels = [
    ['Eventos', 'eventos'],
    ['Sugestões', 'sugestoes'],
    ['Showcase', 'showcase'],
  ] as const;
  for (const [name, kind] of communityPanels) {
    const panel = verified.get(name);
    if (!panel) continue;
    if (community.panel(guildId, kind)) { skipped.push(name + ': configuração existente preservada'); continue; }
    add(name, () => community.setPanel(guildId, kind, panel.channel, panel.message));
  }
  const feedbacks = verified.get('Feedbacks');
  if (feedbacks) {
    if (social.restoreReviewPanel(guildId, feedbacks.channel, feedbacks.message)) restored.push('Feedbacks');
    else skipped.push('Feedbacks: configuração existente preservada');
  }
  const events = verified.get('Eventos');
  if (events) {
    if (restoreEventsPanelLocation(events.channel, events.message)) restored.push('Eventos (estado)');
    else skipped.push('Eventos: estado já configurado; preservado');
  }
  const suggestions = verified.get('Sugestões');
  if (suggestions) {
    if (restoreSuggestionsPanelLocation(suggestions.channel, suggestions.message)) restored.push('Sugestões (estado)');
    else skipped.push('Sugestões: estado já configurado; preservado');
  }
  const showcase = verified.get('Showcase');
  if (showcase) {
    if (restoreShowcasePanelLocation(showcase.channel, showcase.message)) restored.push('Showcase (estado)');
    else skipped.push('Showcase: estado já configurado; preservado');
  }
  const details = [
    restored.length ? 'Recuperados: ' + restored.join(', ') + '.' : 'Nenhuma configuração nova foi gravada.',
    skipped.length ? 'Preservados/ignorados: ' + skipped.join('; ') + '.' : '',
    failures.length ? 'Não confirmados: ' + failures.join('; ') + '.' : '',
    'Nenhuma mensagem antiga foi apagada ou editada.',
  ].filter(Boolean).join('\n');
  return { summary: details, backup };
}

client.on(Events.MessageCreate, async (m) => {
  if (m.inGuild() && !m.author.bot && /^\.\s*recuperarpaineis\s+restaurar\s*$/i.test(m.content)) {
    let notice: Awaited<ReturnType<typeof m.channel.send>> | undefined;
    try {
      const isOwner = m.author.id === m.guild.ownerId;
      const isAuthorizedSecondLeader =
        m.guild.id === '1575287195760197742' &&
        m.member?.roles.cache.has('1575288500511576218') === true;
      if (!isOwner && !isAuthorizedSecondLeader)
        throw new RuleError('Por segurança, somente o proprietário ou o segundo líder autorizado pode restaurar configurações.');
      if (!m.channel.isSendable()) throw new RuleError('Canal incompatível.');
      await removeInvocation(m);
      notice = await m.channel.send({ content: 'Validando os painéis antigos. Nenhuma mensagem será apagada ou editada...', allowedMentions: { parse: [] } });
      const result = await restoreKnownLegacyPanels(m.guild);
      await notice.edit({ content: result.summary + (result.backup ? '\nBackup do banco: ' + result.backup : ''), allowedMentions: { parse: [] } });
    } catch (e) {
      const message = e instanceof RuleError ? e.message : 'Falha na recuperação: ' + (e instanceof Error ? e.message.slice(0, 160) : 'erro desconhecido');
      if (notice) await notice.edit({ content: '⚠️ ' + message, allowedMentions: { parse: [] } }).catch(() => {});
      else if (m.channel.isSendable()) await m.channel.send({ content: message, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return;
  }
  if (m.inGuild() && !m.author.bot && /^\.\s*recuperarpaineis\s*$/i.test(m.content)) {
    let notice: Awaited<ReturnType<typeof m.channel.send>> | undefined;
    try {
      authorizePanelPublication(m.author.id,m.member?.permissions.has(PermissionFlagsBits.ManageGuild)??false,m.guild?.ownerId===m.author.id);
      if (!m.channel.isSendable()) throw new RuleError('Canal incompatível.');
      await removeInvocation(m);
      notice=await m.channel.send({content:'🔎 Inventariando mensagens antigas do Nyvox. Nenhum painel será apagado ou substituído...',allowedMentions:{parse:[]}});
      const guild=m.guild!;
      const me=guild.members.me??await guild.members.fetchMe();
      const found=new Map<string,{channel:string;message:string;kind:string;url:string;title:string;content:string;customIds:string[];labels:string[]}>();
      const classify=(raw:string):string[]=>{
        const rules:Array<[string,RegExp[]]>=[
          ['Tickets',[/nyvox:ticket:/i,/ticket.*open/i,/ticket/i]],
          ['Vagas',[/nyvox:application:/i,/nyvox:recruit/i,/recruit(?:ment)?/i]],
          ['Comunidade',[/community/i,/nyvox:community:/i,/comunidade/i]],
          ['Staff',[/staff/i,/nyvox:staff:/i]],
          ['TempVoice',[/tempvoice/i,/voice:temp/i,/temp.?voice/i]],
          ['Rank Voice',[/voice.*rank/i,/rankvoice/i,/rank.?voz/i]],
          ['Rank Staff',[/staff.*rank/i,/rank.*staff/i]],
          ['Projetos e Sites',[/sites?:/i,/projects?:/i]],
          ['Studio e formulários',[/studio:/i,/form:/i,/formul[aá]rio/i]],
          ['Eventos',[/nyvox:eventreq:(?:open|mine)/i,/nyvox:community:(?:active|agenda)/i,/events:btn:(?:request|mine|active)/i]],
          ['Sugestões',[/nyvox:community:(?:open|browse):sugestoes/i]],
          ['Showcase',[/nyvox:community:(?:open|browse):showcase/i]],
          ['Central de Painéis',[/panels_hub:/i]],
          ['Ferramentas',[/nyvox:microbit:/i,/nyvox:automation:/i,/nyvox:cloud:/i,/nyvox:server:/i]]
        ];
        return rules.filter(([,patterns])=>patterns.some(p=>p.test(raw))).map(([name])=>name);
      };
      let scanned=0,inaccessible=0,channelErrors=0,channelsScanned=0;
      const channels=await guild.channels.fetch();
      for(const channel of channels.values()){
        if(!channel||channel.type!==ChannelType.GuildText)continue;
        const perms=channel.permissionsFor(me);
        if(!perms?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory])){inaccessible++;continue;}
        channelsScanned++;
        try{
          let before:string|undefined;
          for(let page=0;page<5;page++){
            const batch=await channel.messages.fetch({limit:100,...(before?{before}:{})});
            if(!batch.size)break;
            scanned+=batch.size;
            for(const message of batch.values()){
              if(message.author.id!==client.user?.id)continue;
              let raw='';
              try{raw=JSON.stringify({content:message.content,embeds:message.embeds.map(e=>({title:e.title,description:e.description,fields:e.fields})),components:message.components.map(component=>component.toJSON())});}catch{raw=message.content??'';}
              for(const kind of classify(raw)){
                const key=kind+':'+message.id;
                if(!found.has(key)){
                  const customIds:string[]=[];
                  const labels:string[]=[];
                  const walk=(items:unknown[])=>{for(const item of items){if(!item||typeof item!=='object')continue;const x=item as {customId?:string;label?:string;components?:unknown[]};if(x.customId)customIds.push(x.customId);if(x.label)labels.push(x.label);if(Array.isArray(x.components))walk(x.components);}};
                  walk(message.components as unknown[]);
                  const firstEmbed=message.embeds[0];
                  found.set(key,{channel:channel.name,message:message.id,kind,url:message.url,title:firstEmbed?.title??'',content:(message.content||firstEmbed?.description||'').replace(/\\s+/g,' ').slice(0,150),customIds:[...new Set(customIds)].slice(0,12),labels:[...new Set(labels)].slice(0,12)});
                }
              }
            }
            before=batch.last()?.id;
            if(batch.size<100)break;
          }
        }catch(error){
          channelErrors++;
          console.warn('Inventário de painéis: falha no canal '+channel.id,error instanceof Error?error.message:'erro');
        }
      }
      const rows=[...found.values()].sort((a,b)=>a.kind.localeCompare(b.kind)||a.channel.localeCompare(b.channel));
      await notice.edit({content:'🔎 **Inventário detalhado concluído**\\nCanais examinados: **'+channelsScanned+'** | Mensagens analisadas: **'+scanned+'**\\nCanais sem permissão: **'+inaccessible+'** | Falhas ao ler canais: **'+channelErrors+'**\\nCandidatos encontrados: **'+rows.length+'**\\n\\nVou enviar os detalhes em mensagens separadas. Nenhum painel foi alterado.',allowedMentions:{parse:[]}});
      const details=rows.map((x,index)=>'**'+(index+1)+'. '+x.kind+'** — #'+x.channel+'\\nMensagem: '+x.message+'\\n'+(x.title?'Título: '+x.title.slice(0,100)+'\\n':'')+(x.content?'Texto: '+x.content+'\\n':'')+(x.labels.length?'Botões: '+x.labels.join(' | ').slice(0,250)+'\\n':'')+(x.customIds.length?'IDs: `'+x.customIds.join('`, `').slice(0,450)+'`\\n':'')+'Link: '+x.url);
      let chunk='';
      for(const line of details){
        if((chunk+'\\n\\n'+line).length>1750&&chunk){await m.channel.send({content:chunk,allowedMentions:{parse:[]}});chunk='';}
        chunk+=(chunk?'\\n\\n':'')+line;
      }
      if(chunk)await m.channel.send({content:chunk,allowedMentions:{parse:[]}});
      await m.channel.send({content:'⚠️ Inventário somente leitura. Os registros do banco ainda não foram modificados.',allowedMentions:{parse:[]}});
    } catch(e) {
      console.error('Inventário de painéis antigos falhou:',e);
      const detail=e instanceof Error?e.message:'Erro desconhecido';
      const message=e instanceof RuleError?e.message:'Falha no inventário: '+detail.slice(0,180);
      if(notice) await notice.edit({content:'⚠️ '+message,allowedMentions:{parse:[]}}).catch(()=>{});
      else if(m.channel.isSendable()) await m.channel.send({content:message,allowedMentions:{parse:[]}}).catch(()=>{});
    }
    return;
  }
  if (m.inGuild() && !m.author.bot && /^\.\s*(?:atualizarpaineis|atualizarcanais|atualizar\s+(?:os\s+)?canais)\s*$/i.test(m.content)) {
    try {
      authorizePanelPublication(m.author.id,m.member?.permissions.has(PermissionFlagsBits.ManageGuild)??false,m.guild?.ownerId===m.author.id);
      if (!m.channel.isSendable()) throw new RuleError('Canal incompatível.');
      if (!m.deletable) throw new RuleError('Conceda ao Nyvox a permissão Gerenciar mensagens neste canal.');
      await removeInvocation(m);
      const notice=await m.channel.send({content:'🔄 Atualizando todos os canais com painéis cadastrados no Nyvox...',allowedMentions:{parse:[]}});
      const result=await refreshAllPanels();
      const summary=result.failed ? '⚠️ '+result.updated+' painel(is) atualizado(s), '+result.failed+' falha(s) em '+result.total+' rotinas: '+result.failures.join(', ')+'.' : result.updated ? '✅ '+result.updated+' painel(is) atualizado(s) em '+result.total+' rotinas. Nenhuma falha reportada.' : '⚠️ Nenhum painel foi recriado. Verifique se os painéis estão cadastrados e se o banco de dados está persistente.';
      await notice.edit({content:summary,allowedMentions:{parse:[]}});
    } catch(e) {
      const message=e instanceof RuleError?e.message:'Não foi possível atualizar os painéis.';
      if(m.channel.isSendable()) await m.channel.send({content:message,allowedMentions:{parse:[]}}).catch(()=>{});
    }
    return;
  }
  if (m.inGuild() && !m.author.bot && /^\.\s*painel\s+ticket\s*$/i.test(m.content)) {
    await ticketPanelPrefix(m, tickets);
    return;
  }
  if (!m.inGuild() || m.author.bot || m.webhookId || m.system) return;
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
  } catch (e) {
    console.error(
      'Painéis: falha ao executar comando:',
      e instanceof Error ? e.name : 'erro'
    );
    if (m.channel.isSendable()) {
      await m.channel.send({
        content: 'Não foi possível abrir o painel. Verifique as permissões do bot e tente novamente.',
        allowedMentions: { parse: [] },
      }).catch(() => {});
    }
    return;
  }


  const panelCommand =
    /^\.\s*(microbit|criarservidor|automation|cloud|rich|appbuilder|videoai|videoia)(?:\s|$)/i.exec(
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
        !/^\.\s*(?:microbit|criarservidor|automation|cloud|rich|appbuilder|videoai|videoia)\s*$/i.test(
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
      const panelKind = (kind === 'videoia' ? 'videoai' : kind) as ToolPanelKind;
      const previous = m.guildId ? toolPanels.get(m.guildId, panelKind) : undefined;
      if (m.attachments.size && !attach) throw new RuleError('Conceda ao Nyvox a permissão Anexar arquivos para publicar a imagem.');
      const imageAttachments = [...m.attachments.values()].filter(a =>
        a.contentType?.startsWith('image/') || /\\.(png|jpe?g|webp|gif)$/i.test(a.name ?? '')
      );
      if (imageAttachments.length > 1) throw new RuleError('Anexe somente uma imagem ao comando do painel.');
      if (m.attachments.size && imageAttachments.length !== m.attachments.size) throw new RuleError('Este comando aceita somente anexos de imagem.');
      let customBanner: {name:string;attachment:Buffer} | undefined;
      if (imageAttachments[0]) {
        const image = imageAttachments[0];
        if (image.size > 8 * 1024 * 1024) throw new RuleError('A imagem do painel deve ter no máximo 8 MB.');
        const url = new URL(image.url);
        if (!['cdn.discordapp.com','media.discordapp.net'].includes(url.hostname)) throw new RuleError('Anexo de imagem inválido.');
        const response = await fetch(url, {redirect:'error'});
        if (!response.ok) throw new RuleError('Não foi possível baixar a imagem anexada.');
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new RuleError('A imagem do painel deve ter no máximo 8 MB.');
        const mime = response.headers.get('content-type')?.split(';')[0] ?? image.contentType ?? '';
        if (!mime.startsWith('image/')) throw new RuleError('O anexo precisa ser uma imagem válida.');
        const ext = /\\.(png|jpe?g|webp|gif)$/i.exec(image.name ?? '')?.[1]?.toLowerCase()
          ?? ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'} as Record<string,string>)[mime]
          ?? 'png';
        customBanner = {name:'nyvox-panel-banner.'+ext,attachment:bytes};
      }
      const payload =
        kind === 'videoai' || kind === 'videoia'
          ? mediaStudioPanel(customBanner)
          : kind === 'appbuilder'
            ? appBuilderPanel(attach,customBanner)
            : kind === 'rich'
              ? richPanel(attach,customBanner)
              : kind === 'cloud'
                ? cloudPanel(attach,customBanner)
                : kind === 'automation'
                  ? automationPanel(attach,customBanner)
                  : kind === 'microbit'
                    ? microbitPanel(attach,customBanner)
                    : serverPanelPayload(attach,customBanner);
      const posted = await m.channel.send(payload);
      if (m.guildId) toolPanels.set(m.guildId, panelKind, m.channelId, posted.id);
      if (previous && (previous.channel !== m.channelId || previous.message !== posted.id)) {
        const oldChannel = await m.guild.channels.fetch(previous.channel).catch(() => null);
        if (oldChannel?.type === ChannelType.GuildText) {
          const oldMessage = await oldChannel.messages.fetch(previous.message).catch(() => null);
          if (oldMessage && oldMessage.author.id === client.user?.id) await oldMessage.delete().catch(() => {});
        }
      }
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
    if(/^\.canaisativos(?:\s|$)/i.test(m.content.trim())){
      try{
       if(!m.member?.permissions.has(PermissionFlagsBits.ManageGuild))throw new RuleError('Você precisa de Gerenciar servidor para consultar os canais configurados.');
       const rows=configuredChannels(m.guildId);
       const unique=new Map<string,{channel:import('discord.js').GuildBasedChannel; sources:string[]}>();
       for(const row of rows){
        const channel=await m.guild.channels.fetch(row.channel).catch(()=>null);
        if(!channel||channel.guildId!==m.guildId)continue;
        const current=unique.get(channel.id);
        if(current)current.sources.push(row.table);
        else unique.set(channel.id,{channel,sources:[row.table]});
       }
       const valid=[...unique.values()].sort((a,b)=>a.channel.name.localeCompare(b.channel.name,'pt-BR'));
       const lines=valid.map((x,i)=>(i+1)+'. <#'+x.channel.id+'> — **'+x.channel.name+'** `'+[...new Set(x.sources)].join(', ')+'`');
       const chunks:string[]=[];
       for(let i=0;i<lines.length;i+=25)chunks.push(lines.slice(i,i+25).join('\n'));
       const header='## Canais configurados do Nyvox\nConsulta ampliada dos registros dos módulos:';
       const footer='\n\nTotal: **'+valid.length+'** canal(is) único(s).';
       if(!chunks.length)await commandReply(m,{content:header+'\nNenhum canal configurado encontrado.'+footer,allowedMentions:{parse:[],repliedUser:false}});
       else{
        await commandReply(m,{content:header+'\n'+chunks[0]+(chunks.length===1?footer:'\n\nParte 1/'+chunks.length),allowedMentions:{parse:[],repliedUser:false}});
        for(let i=1;i<chunks.length;i++)await m.channel.send({content:chunks[i]+(i===chunks.length-1?footer:'\n\nParte '+(i+1)+'/'+chunks.length),allowedMentions:{parse:[]}});
       }
      }catch(e){await commandReply(m,{content:e instanceof RuleError?e.message:'Não foi possível consultar os canais configurados.',allowedMentions:{parse:[],repliedUser:false}});}
      return;
    }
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
    await automationMessage(m);
  } catch {
    console.warn('Automation Builder: falha ao processar mensagem.');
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
    return;
  }
  try {
    if(/^\.\s*ping\s*$/i.test(m.content)){
      if(m.channel.isSendable()){
        const started=performance.now();
        await m.channel.send({content:pingText(client.ws.ping),allowedMentions:{parse:[]}});
        const elapsed=Math.round(performance.now()-started);
        if(elapsed>=500)console.warn('Nyvox ping: envio REST '+elapsed+'ms; Gateway '+(Number.isFinite(client.ws.ping)&&client.ws.ping>=0?Math.round(client.ws.ping)+'ms':'indisponível'));
      }
      return;
    }
    if(await questAlerts.command(m))return;
    if(await studio.command(m))return;
    if(await partnerships.command(m))return;
    if(await social.command(m))return;
    if(await guard.command(m))return;
    if(await staffRank.command(m))return;
    if(await eventReviewCommand(m,requests,community,db,communityBlocked))return;
    if(await staffLogs.prefix(m))return;
    if(await voicePanels.command(m))return;
    if(await extraModeration(m,channelMod,moderation,staffLogs,communityBlocked))return;
    if(await welcomeCommand(m,welcome,communityBlocked))return;
    if(await staffPanelCommand(m,staffPanel,staffPanelBlocked))return;
    if(await staffInfoCommand(m,staffPanelBlocked,(id,g,u,action)=>db.audit(id,g,u,action),staffInfo))return;
    if(await serverPanelCommand(m,communityBlocked,recruitment))return;
    if(await communityCommand(m,community,db,communityBlocked))return;
    if(await publishSay(m,(id,g,u)=>{db.audit(id,g,u,'Mensagem .say publicada');db.activity(g,u);}))return;
    if(await publishSites(m,sites,staffPanelBlocked))return;
    if(await publishBioxPromo(m))return;
    if(/^\.\s*changeatualizar(?:\s|$)/i.test(m.content)){
      try{
        authorizePanelPublication(m.author.id,m.member?.permissions.has(PermissionFlagsBits.ManageGuild)??false,m.guild?.ownerId===m.author.id);
        if(!/^\.\s*changeatualizar\s*$/i.test(m.content))throw new RuleError('Use .changeatualizar sem argumentos.');
        if(!m.deletable)throw new RuleError('Conceda ao Nyvox Gerenciar mensagens neste canal.');
        const result=await manualChangelog(m.guild,changelogs);
        const status=result.status==='posted'?'Atualização publicada.':'A versão atual já foi publicada.';
        const deleted=await removeInvocation(m);
        await m.author.send({content:status+' Canal: <#'+result.channel+'>.'+(deleted?'':' Não consegui apagar sua mensagem.'),allowedMentions:{parse:[]}}).catch(()=>{});
      }catch(e){
        await m.author.send({content:e instanceof RuleError?e.message:'Não foi possível atualizar o changelog.',allowedMentions:{parse:[]}}).catch(()=>{});
      }
      return;
    }
    const parsed=parsePrefix(m.content);
    if(!parsed) return;
    const target=parsed.targetId?m.mentions.users.get(parsed.targetId):undefined;
    if(parsed.targetId && !target) throw new RuleError('Mencione um membro válido.');
    const attach=m.channel.permissionsFor(client.user!.id)?.has(PermissionFlagsBits.AttachFiles)??false;
    await runCommand({
      guildId:m.guildId,user:m.author,id:m.id,commandName:parsed.name,ping:client.ws.ping,biox,bioxUsername:parsed.bioxUsername,
      target,amount:parsed.amount,item:parsed.item,play:parsed.play,
      channelId:m.channelId,winners:parsed.winners,canManageGuild:m.member?.permissions.has(PermissionFlagsBits.ManageGuild)??false,guildCount:client.guilds.cache.size,memberCount:m.guild.memberCount,
      minutes:parsed.minutes,time:parsed.time,prize:parsed.prize,code:parsed.code,category:parsed.category,message:parsed.message,
      reply:(embed,components=[])=>commandReply(m,{...(parsed.name==='encerrar'||parsed.name==='resortear'?{...brandedPayload(embed,attach),components}:brandedContainerPayload(embed,attach,components)),allowedMentions:{parse:[],repliedUser:false}}),
      privateReply:async embed=>{try{await m.author.send({...containerPayload([embed]),allowedMentions:{parse:[]}});}catch{throw new RuleError('Ative suas mensagens privadas para receber a resposta do Nyvox.');}},
      setupNotifications:()=>notificationChannel(m.guild),
      say:async()=>{throw new RuleError('Use .say diretamente.');},
      notice:async embed=>{
        if(!m.deletable)throw new RuleError('Para publicar sem mostrar seu comando, conceda ao Nyvox a permissão Gerenciar mensagens neste canal. Você também pode usar /recado.');
        if(!m.channel.isSendable())throw new RuleError('Não é possível publicar neste canal.');
        await m.channel.send({...brandedContainerPayload(embed,attach),allowedMentions:{parse:[]}});
        if(!await removeInvocation(m)){
          await commandReply(m,{content:'Recado publicado, mas não consegui apagar seu comando. Apague-o manualmente.',allowedMentions:{parse:[],repliedUser:false}}).catch(()=>{});
        }
      },
    },db,giveaways);
    if(parsed.name!=='missoes')db.activity(m.guildId,m.author.id);
    if(parsed.name==='participar'&&parsed.code)void refreshGiveaway(m.guildId,parsed.code);
  } catch(e) {
    if(!(e instanceof RuleError)) console.error('Falha no comando de prefixo:',e instanceof Error?e.name:'Erro');
    try {await commandReply(m,{embeds:[embed('Não foi possível concluir',e instanceof RuleError?e.message:'Tente novamente em instantes.')],allowedMentions:{parse:[],repliedUser:false}});}
    catch {console.error('Não foi possível responder à mensagem.');}
  } finally {
    if(!await cleanupInvocation(m)&&silentCommandOwner(m.author.id)&&isKnownPrefixCommand(m.content))console.warn('Nyvox: comando não apagado; confira Gerenciar mensagens e permissões do canal.');
  }
});
const refreshes=new Map<string,Promise<void>>();
function refreshGiveaway(g:string,id:string){
  const prev=refreshes.get(id)??Promise.resolve();
  const task=prev.catch(()=>{}).then(async()=>{
    const row=giveaways.get(g,id),post=giveaways.post(id);
    if(!row||!post||row.closed||row.ends_at<=Date.now())return;
    const ch=await client.channels.fetch(row.channel_id);
    if(!ch?.isTextBased()||ch.isDMBased())return;
    const msg=await ch.messages.fetch(post);
    const current=giveaways.get(g,id);if(!current||current.closed||current.ends_at<=Date.now())return;
    const updated=giveawayView(current,giveaways.count(id),[],giveaways.winnerCount(id));
    await msg.edit(giveawayUpdatePayload(msg,updated,id));
  }).catch(()=>{});
  refreshes.set(id,task);
  void task.finally(()=>{if(refreshes.get(id)===task)refreshes.delete(id);});
  return task;
}
let polling=false;
async function checkOffers(){
  if(polling||!client.isReady())return;
  polling=true;
  try{
    async function destination(guild:string,channel:string){
      const target=await client.channels.fetch(channel);
      if(!target?.isSendable()||!('guildId' in target)||target.guildId!==guild||db.alertChannel(guild)!==channel)throw new Error('Canal indisponível');
      return target;
    }
    try{await pollXbox(db,async (guild,channel,notice)=>{
      const target=await destination(guild,channel);
      await target.send(containerPayload([embed('🎮 Xbox Wire',escapeMarkdown(notice.title)+'\n'+notice.url+'\nConsulte as datas, requisitos e elegibilidade na publicação oficial.')]));
    });}catch{console.warn('Fonte Xbox indisponível.');}
    await pollOffers(db,async (guild,channel,offer)=>{
      const target=await destination(guild,channel);
      const e=embed('🎁 '+offer.provider,escapeMarkdown(offer.title)+'\n\n'+offer.note+'\n\n[Ver oferta oficial]('+offer.url+')');
      if(offer.expires!==undefined)e.addFields({name:'Disponível até',value:'<t:'+Math.floor(offer.expires/1000)+':f> · <t:'+Math.floor(offer.expires/1000)+':R>'});
      await target.send({...containerPayload([e]),allowedMentions:{parse:[]}});
    });
  }catch{console.error('Consulta de ofertas indisponível.');}
  finally{polling=false;}
}
const offerTimer=setInterval(()=>{void checkOffers();},1800000);offerTimer.unref();
onClientReady(client,()=>{void checkOffers();});
let running=false;
async function settleGiveaways(){
  if(running||!client.isReady())return;
  running=true;
  try{
    for(const due of giveaways.due()){
      try{
        const row=giveaways.finish(due.guild_id,due.id);
        await refreshes.get(row.id);
        const channel=await client.channels.fetch(row.channel_id);
        if(!channel?.isSendable())throw new Error('Canal indisponível');
        const result=giveawayView(row,giveaways.count(row.id),giveaways.winners(row.guild_id,row.id),giveaways.winnerCount(row.id));
        const attach='permissionsFor' in channel ? channel.permissionsFor(client.user!.id)?.has(PermissionFlagsBits.AttachFiles)??false : false;
        await channel.send({...brandedContainerPayload(result,attach),allowedMentions:{parse:[]},nonce:row.id,enforceNonce:true});
        const post=giveaways.post(row.id);
        if(post&&channel.isTextBased()){
          try{const message=await channel.messages.fetch(post);await message.edit(giveawayUpdatePayload(message,result,row.id,true));}catch{console.error('Não foi possível atualizar o painel do sorteio:',row.id);}
        }
        giveaways.announced(row.id);
      }catch{giveaways.retry(due.id);console.error('Não foi possível anunciar sorteio:',due.id);}
    }
  }catch{console.error('Falha ao consultar sorteios.');}
  finally{running=false;}
}
const toolPanelMarkers:Record<ToolPanelKind,string>={
 tools:'studio:home',
 microbit:'nyvox:microbit:examples',
 criarservidor:'nyvox:server:open:build',
 automation:'nyvox:automation:models',
 cloud:'nyvox:cloud:create',
 rich:'nyvox:rich:configure',
 appbuilder:'nyvox:app:create',
 videoai:'nyvox:media:video',
};
const panelRefreshTasks: Array<{name:string;run:()=>Promise<number|{updated:number;failed:number}>}> = [
 {name:'ticket panels',run:()=>refreshTicketPanels(client,tickets)},
 {name:'Showcase (mensagem principal)',run:async()=>await refreshShowcasePanel(client)?1:0},
 {name:'Sugestões (mensagem principal)',run:async()=>await refreshSuggestionsPanel(client)?1:0},
 {name:'Eventos (mensagem principal)',run:async()=>await refreshEventsPanel(client)?1:0},
 {name:'Showcase (registros comunitários)',run:()=>refreshCommunityPanels(client,community,communityBlocked,['showcase'])},
 {name:'Sugestões (registros comunitários)',run:()=>refreshCommunityPanels(client,community,communityBlocked,['sugestoes'])},
 {name:'Eventos (registros comunitários)',run:()=>refreshCommunityPanels(client,community,communityBlocked,['eventos'])},
 {name:'Staff e Moderação',run:()=>refreshStaffPanels(client,staffPanel,staffPanelBlocked)},
 {name:'staff ranking hierarchy',run:async()=>staffRank.refreshPanels(client)},
 {name:'recruitment application panel',run:async()=>refreshRecruitmentPanels(client,recruitment,communityBlocked)},
 {name:'TempVoice and Call Rank panels',run:async()=>voicePanels.refreshPanels(client)},
 {name:'projects panel',run:async()=>refreshSitesPanels(client,sites,staffPanelBlocked)},
 {name:'published Studio forms',run:async()=>studio.refreshPanels(client)},
  {name:'owner tool panels',run:async()=>{
   let updated=0,failed=0;
   if(!client.isReady())return {updated,failed};
   for(const guild of client.guilds.cache.values()){
    if(migratedToolPanelGuilds.has(guild.id))continue;
    try{
     const channels=await guild.channels.fetch();
     const markers=Object.entries(toolPanelMarkers) as Array<[ToolPanelKind,string]>;
     for(const candidate of channels.values()){
      if(!candidate||candidate.type!==ChannelType.GuildText||!/painel|tools|ferramenta|staff/i.test(candidate.name))continue;
      const textChannel=candidate as import('discord.js').TextChannel;
      const missing=markers.filter(([kind])=>!toolPanels.get(guild.id,kind));
      if(!missing.length)break;
      const me=guild.members.me??await guild.members.fetchMe();
      if(!textChannel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory]))continue;
      const recent=await textChannel.messages.fetch({limit:50});
      for(const [kind,marker] of missing){
       const legacy=recent.find(message=>message.author.id===client.user?.id&&JSON.stringify(message.components).includes(marker));
       if(legacy)toolPanels.set(guild.id,kind,textChannel.id,legacy.id);
      }
     }
     migratedToolPanelGuilds.add(guild.id);
    }catch(error){failed++;console.warn('[Auto-Recovery] Migração do painel de ferramentas indisponível: '+(error instanceof Error?error.name:'falha'));}
   }
   for(const cfg of toolPanels.configs()){
    const guild=client.guilds.cache.get(cfg.guild);if(!guild?.available)continue;
    try{
     const channel=await guild.channels.fetch(cfg.channel,{force:true});
     if(channel?.type!==ChannelType.GuildText)continue;
     const me=guild.members.me??await guild.members.fetchMe();
     const permissions=channel.permissionsFor(me);
     if(!permissions?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]))continue;
     const recent=await channel.messages.fetch({limit:100});
     const marker=toolPanelMarkers[cfg.kind];
     const matches=[...recent.values()].filter(message=>message.author.id===client.user?.id&&JSON.stringify(message.components.map(x=>x.toJSON())).includes(marker)).sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
     let old=await channel.messages.fetch(cfg.message).catch((error:unknown)=>{if(error&&typeof error==='object'&&'code' in error&&Number(error.code)===10008)return null;throw error;});
     if(!old)old=matches[0]??null;
     if(old&&old.author.id!==client.user?.id)continue;
     const attach=permissions.has(PermissionFlagsBits.AttachFiles);
     const payload:any=cfg.kind==='tools'?toolsPanel(true):cfg.kind==='microbit'?microbitPanel(true):cfg.kind==='criarservidor'?serverPanelPayload(true):cfg.kind==='automation'?automationPanel(true):cfg.kind==='cloud'?cloudPanel(true):cfg.kind==='rich'?richPanel(true):cfg.kind==='appbuilder'?appBuilderPanel(true):mediaStudioPanel();
     if(Array.isArray(payload.files)&&payload.files.length&&!attach)continue;
     const posted=old?await old.edit({...payload,attachments:[]}):await channel.send(payload);
     toolPanels.set(guild.id,cfg.kind,channel.id,posted.id);
     for(const duplicate of matches)if(duplicate.id!==posted.id)await duplicate.delete().catch(()=>{});
     updated++;
    }catch(error){failed++;console.warn('[Auto-Recovery] Painel de ferramenta indisponível: '+cfg.kind+' / '+(error instanceof Error?error.name:'falha'));}
   }
   return {updated,failed};
  }},
 {name:'staff information panel',run:async()=>refreshStaffInfoPanels(client,staffInfo,staffPanelBlocked,g=>staffPanel.get(g)?.channel)},
 {name:'community review panel',run:async()=>social.refreshReviewPanels(client)},
 {name:'panels hub',run:async()=>await refreshPanelsHub(client)?1:0},
];
let panelRefreshBusy = false;
const automaticPanelRefreshTasks=panelRefreshTasks.filter(task=>!/^(?:Showcase|Sugestões|Eventos) \(/.test(task.name));
async function runPanelRefresh(tasks:typeof panelRefreshTasks){
 if(panelRefreshBusy) throw new RuleError('Já existe uma atualização de painéis em andamento.');
 panelRefreshBusy=true; const failures:string[]=[];let updated=0,failed=0;
 try {
  for(const task of tasks){
   try{
    const result=await task.run();
    if(typeof result==='number')updated+=result;
    else{updated+=result.updated;failed+=result.failed;if(result.failed)failures.push(task.name);}
   }catch(error){failed++;failures.push(task.name);console.error('[Painéis] '+task.name+': '+(error instanceof Error?error.name:'falha'));}
  }
 }finally{panelRefreshBusy=false;}
 return {total:tasks.length,updated,failed,failures};
}
async function refreshAllPanels(){return runPanelRefresh(panelRefreshTasks);}
async function refreshAutomaticPanels(){return runPanelRefresh(automaticPanelRefreshTasks);}
;
async function refreshBannerPanels(){
 if(panelRefreshBusy||!client.isReady())return;
 try{
  const result=await refreshAutomaticPanels();
  console.log('[Painéis] Verificação automática concluída: '+result.updated+' atualizados; '+result.failed+' falhas em '+result.total+' rotinas.');
 }catch(error){console.warn('[Painéis] Verificação automática parcial: '+(error instanceof Error?error.name:'falha'));}
}
// A primeira reconciliação ocorre após o Gateway ficar pronto; depois, a cada 10 minutos.
onClientReady(client,()=>{void refreshBannerPanels();});
const bannerPanelTimer=setInterval(()=>{void refreshBannerPanels();},600000);
bannerPanelTimer.unref();
const timer=setInterval(()=>{void settleGiveaways();},15000);
timer.unref();
onClientReady(client,()=>{void settleGiveaways();});
const communityTimer=setInterval(()=>{void tickCommunity(client,community,communityBlocked);void tickRequests(client,requests,communityBlocked);},30000);communityTimer.unref();
const changelogTimer=setInterval(()=>{if(client.isReady())void autoChangelogs(client,changelogs);},120000);changelogTimer.unref();
onClientReady(client,()=>{void autoChangelogs(client,changelogs);});
onClientReady(client,()=>{void tickCommunity(client,community,communityBlocked);});
client.on(Events.Error,(error)=>console.error('Erro na conexão com o Discord:',error instanceof Error?error.message:'erro desconhecido'));
client.on(Events.ShardDisconnect,(event,shardId)=>console.error('[Gateway] shard '+shardId+' desconectado; código='+event.code));
client.on(Events.ShardReconnecting,(shardId)=>console.warn('[Gateway] reconectando shard '+shardId+'.'));
client.on(Events.ShardResume,(shardId,replayedEvents)=>console.log('[Gateway] shard '+shardId+' reconectado; eventos recuperados='+replayedEvents+'.'));
client.on(Events.ShardError,(error,shardId)=>console.error('[Gateway] erro no shard '+shardId+': '+(error instanceof Error?error.message:'erro desconhecido')));
let gatewayWatchdogStarted=false;
client.once(Events.ClientReady,()=>{
 if(gatewayWatchdogStarted)return;
 gatewayWatchdogStarted=true;
 let unavailableSince:number|undefined;
 const gatewayWatchdog=setInterval(()=>{
  // Client.isReady() can remain true while discord.js is reconnecting.
  // A valid Gateway heartbeat latency confirms the WebSocket is active.
  const gatewayReady=client.isReady()&&Number.isFinite(client.ws.ping)&&client.ws.ping>=0;
  if(gatewayReady){unavailableSince=undefined;return;}
  unavailableSince??=Date.now();
  const unavailableFor=Date.now()-unavailableSince;
  if(unavailableFor>=180000){
   console.error('[Gateway] WebSocket indisponível por 180 segundos (status='+client.ws.status+'); encerrando processo para o Railway reiniciar o Nyvox.');
   clearInterval(gatewayWatchdog);
   process.exit(1);
  }
 },15000);
});
for(const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{clearInterval(timer);clearInterval(offerTimer);clearInterval(communityTimer);clearInterval(changelogTimer);clearInterval(bannerPanelTimer);client.destroy();questAlerts.close();studio.close();social.close();giveaways.close();biox.close();tickets.close();changelogs.close();closeActivityServer();hostHttp?.server.close();apps.close();antiScam.close();community.close();recruitment.close();staffPanel.close();staffInfo.close();toolPanels.close();staffRank.close();guard.close();welcome.close();voicePanels.close();channelMod.close();requests.close();staffLogStore.close();moderation.close();db.close();process.exit(0);});
try {await client.login(token);} catch (error) {console.error('[Discord login] '+formatLoginFailure(error,token));clearInterval(timer);clearInterval(offerTimer);clearInterval(communityTimer);clearInterval(bannerPanelTimer);client.destroy();questAlerts.close();studio.close();social.close();giveaways.close();biox.close();tickets.close();changelogs.close();closeActivityServer();hostHttp?.server.close();apps.close();antiScam.close();community.close();recruitment.close();staffPanel.close();staffRank.close();guard.close();welcome.close();voicePanels.close();channelMod.close();requests.close();staffLogStore.close();moderation.close();db.close();process.exitCode=1;}
