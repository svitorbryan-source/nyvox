import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  TextDisplayBuilder,
  escapeMarkdown,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { ownerFor } from './owners.ts';

const BUTTON_ID = 'panels_hub:btn:extensions';
const SEARCH_AGAIN_ID = 'panels_hub:extensions:search';
const MODAL_ID = 'panels_hub:extensions:modal';
const GITHUB_API = 'https://api.github.com';

type GitHubRepository = {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  archived: boolean;
  disabled: boolean;
  fork: boolean;
  pushed_at: string | null;
  license: { spdx_id?: string | null; name?: string | null } | null;
  default_branch: string;
};

type GitHubSearchResponse = { items?: GitHubRepository[]; message?: string };

function isOwner(userId: string): boolean {
  return Boolean(ownerFor(userId));
}

function clean(value: unknown, max = 220): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

function safeRepositoryUrl(repo: GitHubRepository): string | undefined {
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo.full_name)) return;
  const expected = 'https://github.com/' + repo.full_name;
  return repo.html_url === expected || repo.html_url === expected + '/' ? expected : undefined;
}

export function assessExtension(repo: GitHubRepository): { label: string; notes: string[] } {
  const notes: string[] = [];
  let concerns = 0;
  if (repo.archived || repo.disabled) {
    notes.push('Repositório arquivado ou desativado.');
    concerns += 3;
  }
  if (repo.fork) {
    notes.push('É um fork; confira a origem e as alterações.');
    concerns += 1;
  }
  if (!repo.license || !repo.license.spdx_id || repo.license.spdx_id === 'NOASSERTION') {
    notes.push('Licença não identificada; verifique as condições de uso.');
    concerns += 1;
  }
  const pushed = repo.pushed_at ? Date.parse(repo.pushed_at) : NaN;
  if (!Number.isFinite(pushed) || Date.now() - pushed > 730 * 86400000) {
    notes.push('Sem atualização recente identificável (mais de 2 anos ou data ausente).');
    concerns += 1;
  }
  if (repo.stargazers_count < 5) {
    notes.push('Pouca adoção pública; popularidade não comprova segurança.');
    concerns += 1;
  }
  return {
    label: concerns >= 3 ? 'Atenção: vários sinais de risco' : concerns > 0 ? 'Revisão manual necessária' : 'Metadados sem alertas óbvios',
    notes,
  };
}

async function searchRepositories(query: string): Promise<GitHubRepository[]> {
  const params = new URLSearchParams({
    q: query + ' discord.js',
    sort: 'stars',
    order: 'desc',
    per_page: '5',
  });
  const response = await fetch(GITHUB_API + '/search/repositories?' + params, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Nyvox-Extension-Finder' },
    signal: AbortSignal.timeout(9000),
  });
  if (response.status === 403 || response.status === 429) {
    throw new Error('O GitHub limitou temporariamente as pesquisas. Aguarde alguns minutos e tente novamente.');
  }
  if (!response.ok) throw new Error('O GitHub não respondeu à pesquisa (HTTP ' + response.status + ').');
  const data = await response.json() as GitHubSearchResponse;
  return Array.isArray(data.items) ? data.items.slice(0, 5) : [];
}

function searchModal() {
  return new ModalBuilder()
    .setCustomId(MODAL_ID)
    .setTitle('Extension Finder')
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('query')
          .setLabel('Qual extensão ou função você procura?')
          .setPlaceholder('Ex.: sistema de reputação, música, economia')
          .setStyle(TextInputStyle.Short)
          .setMinLength(3)
          .setMaxLength(80)
          .setRequired(true)
      )
    );
}

function finderPanel() {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent([
      '## Extension Finder',
      'Pesquise projetos públicos do GitHub relacionados a extensões para bots Discord.',
      '',
      '**O que o buscador verifica:** atividade recente, licença declarada, adoção pública, forks e estado do repositório.',
      '',
      '-# A triagem usa metadados públicos. Não é auditoria de código nem garantia de segurança. O Nyvox não instala nem executa extensões.',
    ].join('\n')))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(BUTTON_ID).setLabel('Pesquisar extensões').setStyle(ButtonStyle.Primary)
      )
    );
  return { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

function resultsPanel(query: string, repos: GitHubRepository[]) {
  const container = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent('## Resultados do Extension Finder\n**Pesquisa:** ' + query + '\n**Encontrados:** ' + repos.length + ' repositório(s)')
  );
  const links: ButtonBuilder[] = [];
  for (const [index, repo] of repos.entries()) {
    const url = safeRepositoryUrl(repo);
    if (!url) continue;
    const assessment = assessExtension(repo);
    const description = escapeMarkdown(clean(repo.description, 180) || 'Sem descrição pública.');
    const license = escapeMarkdown(clean(repo.license?.spdx_id || repo.license?.name, 40) || 'Não identificada');
    const updated = repo.pushed_at && Number.isFinite(Date.parse(repo.pushed_at))
      ? new Date(repo.pushed_at).toISOString().slice(0, 10)
      : 'desconhecida';
    const notes = assessment.notes.length ? assessment.notes.slice(0, 3).join(' ') : 'Nenhum alerta básico nos metadados consultados.';
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent([
      '**' + (index + 1) + '. ' + escapeMarkdown(clean(repo.full_name, 100)) + '**',
      description,
      '⭐ ' + repo.stargazers_count.toLocaleString('pt-BR') + ' · Forks: ' + repo.forks_count.toLocaleString('pt-BR') + ' · Licença: ' + license,
      'Atualizado: ' + updated + ' · **' + assessment.label + '**',
      '-# ' + notes,
    ].join('\n')));
    links.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel('Abrir ' + clean(repo.full_name.split('/')[1], 65)));
  }
  if (links.length) {
    for (let i = 0; i < links.length; i += 5) {
      container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...links.slice(i, i + 5)));
    }
  }
  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(SEARCH_AGAIN_ID).setLabel('Nova pesquisa').setStyle(ButtonStyle.Secondary)
    )
  );
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent('-# Revise o código, dependências, permissões e histórico do projeto antes de considerar qualquer instalação.'));
  return { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

export async function extensionFinderInteraction(
  interaction: ButtonInteraction | ModalSubmitInteraction,
): Promise<boolean> {
  if (interaction.isButton() && interaction.customId !== BUTTON_ID && interaction.customId !== SEARCH_AGAIN_ID) return false;
  if (interaction.isModalSubmit() && interaction.customId !== MODAL_ID) return false;
  if (!isOwner(interaction.user.id)) {
    await interaction.reply({ content: 'Este recurso é exclusivo do proprietário do Nyvox.', flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } }).catch(() => {});
    return true;
  }
  try {
    if (interaction.isButton()) {
      await interaction.showModal(searchModal());
      return true;
    }
    const query = clean(interaction.fields.getTextInputValue('query'), 80);
    if (query.length < 3) throw new Error('Digite pelo menos 3 caracteres para pesquisar.');
    await interaction.deferReply({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    const repos = await searchRepositories(query);
    if (!repos.length) {
      const empty = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent('## Nenhuma extensão encontrada\nNão encontramos repositórios correspondentes. Tente outros termos, como “discord.js moderation”.'));
      empty.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(SEARCH_AGAIN_ID).setLabel('Nova pesquisa').setStyle(ButtonStyle.Secondary)));
      await interaction.editReply({ components: [empty], allowedMentions: { parse: [] } });
    } else {
      await interaction.editReply({ ...resultsPanel(query, repos), allowedMentions: { parse: [] } });
    }
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível pesquisar extensões.';
    if (interaction.deferred || interaction.replied) {
      const panel = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent('## Extension Finder\n' + message));
      panel.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(SEARCH_AGAIN_ID).setLabel('Tentar novamente').setStyle(ButtonStyle.Secondary)));
      await interaction.editReply({ components: [panel], allowedMentions: { parse: [] } }).catch(() => {});
    } else {
      await interaction.reply({ content: message, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return true;
  }
}

export { BUTTON_ID as EXTENSION_FINDER_BUTTON_ID, finderPanel as extensionFinderPanel };
