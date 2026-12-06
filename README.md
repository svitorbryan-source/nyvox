# Nyvox — V2.7.0

Seu servidor, novas possibilidades.

Bot multifuncional para Discord, em português e sem moderação. Economia virtual sem valor monetário, perfis, badges e minigames sem apostas.

## Atualizações e ajuda
A central .ajuda apresenta as categorias em uma lista compacta. O comando .changeatualizar é exclusivo dos donos cadastrados com Gerenciar servidor e publica a versão em execução no canal de changelog configurado, sem duplicar anúncios. Exige Gerenciar mensagens no canal de origem para apagar a invocação. Não reativa canais desativados.

## Nyvox App Builder
Publique .appbuilder (donos cadastrados com Gerenciar servidor; bot com Gerenciar mensagens). O membro informa nome, URL pública de imagem opcional e descrição (enviada à Groq); cria até três rascunhos privados, expiram após sete dias. Prévia interativa nativa do Discord com navegação, tarefas, checklists, notas e contadores (estado temporário de teste, não altera o rascunho); celular virtual web opcional com dados comprimidos no fragmento (válido por 15 minutos na interface; não é autenticação; não compartilhe), alterações e ZIP com a mesma interface. O modelo retorna apenas dados estruturados; código fixo implementa listas, tarefas, checklists, notas e contadores locais. Não há backend, APK compilado, execução de código da IA. O ZIP contém configuração Capacitor e instruções para Android. Compartilha os limites e a chave GROQ_API_KEY existentes.

## Nyvox Rich (prévia desktop)
Use .rich para publicar o painel (mesmas regras dos donos). O membro configura textos, imagens (links HTTPS diretos ou chaves cadastradas, uma por linha) e links de botões e recebe um ZIP privado com cliente local Node.js. Extraia e execute npm install e npm start no computador com Discord desktop. O nome depende do Application ID registrado. Não recebe tokens nem mantém presença remota; Android ainda não está disponível. Banner específico: assets/nyvox-rich.png.

## Nyvox Cloud
Publique com .cloud (somente donos cadastrados com Gerenciar servidor; bot precisa de Gerenciar mensagens). O painel oferece Bot Hosting, Web Hosting e App Hosting, com seleção privada e importação guiada pelo GitHub nos provedores oficiais. Cada membro usa a própria conta no provedor. O Nyvox não recebe tokens, não executa deploys e não consulta métricas diretamente nesta versão. Limites e disponibilidade dependem dos provedores.

## Automation Builder
Publique com .automation (somente donos cadastrados com Gerenciar servidor; bot precisa de Gerenciar mensagens). O comando fica fora da ajuda. Os membros selecionam Discord Bot, Website, Roblox Studio, Automation ou Scripts; modelos preenchem uma descrição editável. A mesma GROQ_API_KEY e limites compartilhados são usados. A entrega privada é um ZIP com código-fonte e README.md, para projetos iniciais pequenos. O bot não executa, hospeda nem garante a compilação dos projetos. Revise antes de executar. O banner original está em assets/automation-builder.png.

## V2.4.0 — Painéis e projetos
Use /criarservidor ou .criarservidor e .microbit para publicar painéis. Somente donos cadastrados do Nyvox com Gerenciar servidor podem publicar; comandos fora da ajuda pública. Os membros podem usar os botões normalmente, sujeitos às permissões e limites de cada função. Comandos de prefixo são apagados após publicar e exigem Gerenciar mensagens no bot. O slash publica uma mensagem independente. Micro Bit usa prefixo para manter o limite de comandos slash. Os botões de geração enviam somente a descrição digitada para a Groq, mediante aviso no formulário; não envie dados pessoais. Configure GROQ_API_KEY no ambiente do host, opcional GROQ_PROJECT_MODEL (padrão openai/gpt-oss-120b; modelo disponível na cota gratuita da Groq, sujeito a limites da conta). Sem chave, modelos manuais e exemplos permanecem disponíveis. Limites em memória: 1 geração/minuto por usuário, 30/hora globais, 3 simultâneas. Código micro:bit em TypeScript para copiar no MakeCode e testar; não é compilado nem executado pelo bot. Estruturas geradas só criam itens após prévia e confirmação pelo dono, cargos sem permissões. Tickets continuam exclusivamente humanos. O banner server-builder.png é servido em PNG original; o arquivo enviado com nome automático também é reconhecido. Use a permissão Anexar arquivos e Gerenciar mensagens para publicar sem deixar o comando.

## V2.3.1 — Divulgação BioX

No canal #biox, responda à mensagem original com `.parceriabiox` ou anexe a imagem original ao comando. Somente donos do Nyvox com Gerenciar servidor; se VEXORA_GUILD_ID estiver definido, somente nessa guild. O banner original é copiado do CDN do Discord (até 8 MB), com texto atualizado e botão para BioX. Não modifica a publicação de outro bot. Comando exclusivo de prefixo, fora da ajuda pública. Nenhum banner substituto é gerado.

## V2.3.0 — Central de criação

/criarservidor ou .criarservidor publica painel para quem pode gerenciar o servidor. 11 modelos, com seleção independente de categorias, canais de texto, voz e cargos. Personalizar abre formulário para uma categoria vazia, até 20 canais de texto ou voz por operação, ou até 12 cargos com cores Nome | #hex. Destino deve pertencer ao solicitante e ter o Nyvox instalado; prévia e confirmação obrigatórias. Cargos são decorativos sem permissões; não configura acesso privado, tickets ou AutoMod automaticamente. Não remove itens existentes, ignora duplicados e categorias com permissões personalizadas. Falhas parciais são informadas.

## V2.2.3 — Ajuda dos membros

.ajuda e /ajuda mostram um catálogo público de 86 comandos, sem ações exclusivas de administradores, donos do bot e equipe de atendimento. Menu de seleção com retorno ao início, navegação exclusiva do solicitante e exemplos com o prefixo correto. /ticket avaliar aparece como comando de membro, sem painel ou fila. Os comandos internos e suas autorizações não foram alterados. Disponibilidade de ações ainda depende dos requisitos de cada comando e das permissões configuradas no Discord.

## V2.2.2 — Changelogs objetivos

Em cada versão, escreva em src/release.ts apenas mudanças reais e perceptíveis para os usuários (novidades, melhorias, correções e remoções). Até cinco linhas de 100 caracteres por idioma, uma mudança por linha e traduções correspondentes. Não inclua recursos que continuam iguais, arquivos preservados, commits, testes, CI ou detalhes de implantação. Notas técnicas pertencem ao PR/commit, não ao Discord. A validação impede notas vazias, duplicadas, longas ou com quebras de linha; a seleção semântica das mudanças é responsabilidade de quem prepara a versão. Banner, autoria e publicação automática continuam disponíveis. Não altera mensagens anteriores.

## V2.2.1 — Permissões de logs

Use /logs configurar equipe:@Staff equipe2:@Gestão equipe3:@Suporte (até oito cargos). Selecionar todos os cargos não administrativos que podem visualizar os logs; não concede nem modifica permissões. Canais devem negar explicitamente Ver canal a @everyone e permitir ao menos um cargo autorizado e ao Nyvox. O cargo gerenciado do próprio bot é reconhecido automaticamente. Acesso individual ou outros cargos não autorizados bloqueiam o envio, exceto dono/administradores nativos. Diagnóstico informa o motivo de cada canal rejeitado. Reconfigure para cadastrar cargos adicionais. Configuração antiga de cargo único continua legível. Banners enviados anteriormente preservados.

## V2.2.0 — Logs administrativos

Crie os oito canais privados da categoria Logs; /logs configurar equipe:@Staff associa nomes, aceitando emojis e acentos, sem alterar permissões. Destinos devem estar invisíveis a @everyone e restritos ao cargo indicado, bot e administradores; canais incompatíveis são ignorados. /logs status e desativar. Registros de punições/auditoria requerem Ver registro de auditoria; AutoMod observa regras nativas do Discord. Edições/exclusões registram metadados, sem conteúdo nem anexos, autoria pode faltar em eventos não cacheados e exclusão não atribui autor da ação. Calls registram entradas, saídas e mudanças públicas, sem áudio. Não registra mensagens/calls privadas, não há recuperação retroativa. Tickets registram abertura, assunção, encerramento e avaliação, sem motivo ou transcrição; /ticket avaliar nota:1-5 pelo solicitante até 24h após fechar, uma vez por último ticket. Registros são best effort, limitados a 20 envios concorrentes por servidor; não são trilha de auditoria infalível. Informe membros sobre a política de logs e restrinja retenção/acesso. 100 comandos slash, limite global. 

## V2.1.1 — Identidade dos changelogs

Publicações são enviadas pelo próprio Nyvox, com nome no título, foto de perfil real na miniatura e menção ao bot sem notificação. Mantém o banner existente e a deduplicação por versão.

## V2.1.0 — Atendimento humano e changelogs

IA retirada dos tickets, comandos de IA excluídos, consentimentos antigos desativados na inicialização. Não há chamadas Groq em runtime; a variável antiga pode ser removida do host. Dados históricos SQLite permanecem, sem alteração de tickets ativos. Painel Components V2 com os banners originais Nyvox, thumbnail do servidor ou bot, seções Suporte, Pagamento / VIP e Denúncia. /ticket painel equipe:@Atendimento publica ou atualiza; migração automática de painéis antigos conhecidos quando o bot inicia. Requer Anexar arquivos para banner, Ver canal, Enviar mensagens e Ler histórico. Botões antigos de IA não funcionam; use Assumir e Encerrar. Canal de ticket excluído ao encerrar, como antes.

Crie 📋・changelogs na Vexora (também reconhece chance-logs); se houver exatamente um canal compatível com permissões, Nyvox detecta automaticamente na inicialização e a cada dois minutos. /changelog configurar publica a versão atual se ainda não foi enviada e cadastra o canal por ID, com cargo opcional. /changelog status e desativar disponíveis; Gerenciar servidor obrigatório. Não menciona @everyone. Notas bilíngues e versão vêm de src/release.ts, que precisa ser atualizado com package.json a cada release. Registro SQLite por servidor/versão e verificação de mensagens recentes previnem duplicatas em reinícios; não anuncia downgrade. Não publica versões sem notas correspondentes. Mantém apenas 99 comandos slash globais. Verifique o funcionamento real no Discord após reimplantar.

## V2.0.0 — Assistente multimodal (histórico; removido na V2.1)

Mantém o nome Nyvox e os comandos de atendimento. Memória em RAM de até 24 mensagens (12 pares), duas horas de inatividade, orçamento de contexto de 6500 caracteres; descartada ao assumir/encerrar, sem arquivos ou histórico de buscas. Fila limitada de mensagens, 3 simultâneas globais, cotas existentes. GPT-OSS 20B principal, 120B fallback em falhas transitórias, Qwen 3.8 27B para imagem, sem segunda chave. Pesquisa Groq sob demanda. Nenhum modelo pode executar ações ou código no host. /ticket anexos ativar:true permite, exclusivamente pelo solicitante, um PNG/JPG/WebP até 3 MB ou TXT/MD/CSV/JSON e código UTF-8 até 16 KB (até 10 mil caracteres enviados). Não suporta PDF/DOCX/ZIP/áudio/vídeo. Arquivos não persistem; imagens não têm anonimização garantida, recorte antes de enviar. Revogar desativa e cancela chamadas locais. /ticket conhecimento acao:editar texto:... (Gerenciar servidor) define base pública de até 2400 caracteres, isolada por guild; ver e limpar também disponíveis. /ticket diagnostico consulta apenas configuração e endpoints públicos fixos BioX/Discord, não confirma a saúde completa. Sinais heurísticos de phishing não são análise de reputação. Reconhece fundador/equipe com IDs e permissões sem conceder novos acessos. Atualize o painel e política de privacidade. Groq pode cobrar conforme plano; modelos e pesquisa sujeitos à disponibilidade e cotas. Testes simulados, validar no Discord.

## V1.4.0 — Contexto do servidor e referências

Vexora é a comunidade independente, Nyvox o bot; Hz é o fundador informado. Identificação por ID existente, sem conceder permissões. VEXORA_GUILD_ID opcional fixa a guild; sem ela, identifica pelo nome Vexora. Base de BioX: plataforma de perfis e biolinks, URL oficial informada https://biox-bio.vercel.app/. O bot usa nomes de canais públicos visíveis ao solicitante e ao bot; não lê mensagens de outros canais, não envia IDs ou canais privados. Menções e URLs Discord são resolvidas localmente; links públicos são sanitizados sem parâmetros, fragmentos ou caminhos sensíveis e enviados como referência, não acessados diretamente pelo host. Respostas sem pesquisa podem usar até seis turnos recentes em memória volátil por ticket (15 min de inatividade), descartados ao assumir/encerrar; buscas não recebem esse histórico. Atualize o painel e aviso de privacidade antes de usar. Pesquisa só sob demanda, payload alinhado ao exemplo da Groq, tool_choice required, sem include_reasoning/citation_options com a ferramenta; fallback transparente em 400/403/422. Logs registram apenas status HTTP. Não inventa serviços ou planos. Abertura e exclusão automática preservadas. Testes simulados; API real e canais precisam de teste no Discord.

## V1.3.0 — IA com pesquisa e encerramento definitivo

GPT-OSS 20B com ferramenta oficial browser_search via Groq, escolha automática, sem segunda chave. Pesquisa pode usar Exa e tem custo/cota próprios. Fallback sem pesquisa em caso de rejeição da ferramenta, com aviso explícito; erros 429 não são repetidos. Abertura simplificada. Mensagens de texto curtas e até 2400 caracteres; até 2800 na resposta; avisos sobre limites, mensagens bloqueadas, indisponibilidade e concorrência. Intervalo reduzido para 3s e 40 solicitações por ticket, 60 por servidor/dia e 150 globais/dia permanecem. Sem histórico ou anexos enviados. A política do painel informa pesquisa pública; revise aviso de privacidade e republique o painel. Encerrar exclui definitivamente o canal e as mensagens, apenas após validação do canal registrado e permissão; status fechado só após confirmação de exclusão. Tickets antigos já arquivados não são apagados em lote. Comandos IA ASSUMO/ASSUME mantidos. Testes simulados não confirmam a chave real nem o acesso ao browser_search.

## V1.2.2 — Assistente generalista

Responde perguntas gerais, inclusive fora do Discord, programação, estudos, ciência, idiomas e escrita. Limite de entrada 1200 caracteres; resposta até 1400. Filtro de dados concretos preservado, sem bloquear palavras educacionais isoladas. Não possui internet, ferramentas ou histórico enviado à API. Mantém consentimento, cotas, equipe humana, comandos de transferência e encerramento. A mesma GROQ_API_KEY funciona; republique o painel apenas para atualizar a descrição. A filtragem de credenciais é heurística e não garante anonimização.

## V1.2.1 — Passagem de atendimento

Com GROQ_API_KEY configurada e /ticket ia ativar:true, republique /ticket painel. A primeira opção Suporte geral • IA informa o envio de novas perguntas à Groq e inicia o atendimento automaticamente após abrir o ticket. Suporte humano permanece disponível; demais assuntos são humanos. O motivo inicial nunca vai à API. Dentro de um ticket aberto, a equipe usa `.IA ASSUMO` para pausar a IA, que responde uma confirmação curta e fica em silêncio; `.IA ASSUME` retoma somente se a IA estiver habilitada e o solicitante tiver autorizado. A assunção é persistente no SQLite. A revogação do consentimento não pode ser ignorada. Requisições em andamento são abortadas localmente quando a equipe assume. Encerramento automático preservado.

## V1.2.0 — Encerramento e assistente opcional

Encerrar arquiva o canal imediatamente, renomeia para fechado-ID e retira o acesso do solicitante comum, sem segundo clique. Preserva mensagens no Discord para equipe; proprietários e administradores têm acesso nativo. Não apaga o histórico. Verifique as permissões do cargo de atendimento.

IA: crie uma chave em https://console.groq.com/keys, configure GROQ_API_KEY somente nas variáveis secretas da hospedagem e habilite Zero Data Retention em https://console.groq.com/docs/your-data. Configure aviso de privacidade do servidor antes de ativar /ticket ia ativar:true. A integração usa GPT-OSS 20B via Groq, sem ferramentas, sem treinamento, somente perguntas novas do solicitante que optou pelo assistente em tickets de suporte geral. Não envia motivo inicial, histórico, anexos ou IDs; filtro básico não garante remoção de todos os dados pessoais. Nunca envie dados sensíveis. Respostas automáticas pausam se a equipe assumir, solicitante escolher atendimento humano ou administrador desligar a IA. Limites: 12 tentativas por ticket, 20 segundos entre chamadas, 60 por servidor/dia, 150 globais/dia, máximo de três requisições simultâneas. Sem chave, o atendimento humano continua normal. Uso de API sujeito aos limites e preços do provedor. Testes usam resposta simulada; integração real depende da configuração da chave. Repita /ticket painel para atualizar o aviso.

## V1.1.0 — Atendimento (histórico)

Use /ticket painel equipe:@Atendimento no canal de abertura. Requer Gerenciar servidor para configurar e Gerenciar canais/cargos, Ver canal, Enviar mensagens, Ler histórico, Anexar arquivos e Inserir links no bot. O cargo do bot deve ficar acima do cargo escolhido. Cria categoria privada e painel com cinco assuntos. Cada usuário pode ter um ticket ativo; limite de 30 por servidor. O solicitante e a equipe recebem acesso explícito ao canal, com a exceção nativa de proprietários/administradores. A equipe assume; equipe ou solicitante confirma encerramento. Fechar preserva o canal, impede escrita do solicitante quando ele não tem Administrador, e libera nova abertura respeitando intervalo de um minuto. /ticket ativos mostra fila visível à equipe, /ticket status mostra situação no canal. SQLite guarda somente metadados e status, sem copiar mensagens nem exportar transcrições. Motivo fica no canal Discord. Não apaga canais automaticamente. Canais encerrados precisam ser removidos manualmente quando adequado. Painel antigo deixa de funcionar após publicar novo. Não altera cargo de atendimento de uma categoria existente para evitar vazamento. Validar em servidor de teste antes de uso geral.

## V1.0.0

97 comandos slash. Registro global no início e atualização da guild configurada; desative auto-registro com NYVOX_REGISTER_SLASH=false. Prefixo antigo mantido para compatibilidade; novos comandos são slash. /economia cria ou reutiliza o canal economia e publica o painel, com Gerenciar servidor e permissões do bot. /criarservidor permanece, Inspira Server descontinuado. Cidade RP opcional, persistente no SQLite existente: profissões, atividades, itens fictícios, prisão virtual temporária, fiança e desafios contra NPC, sem afetar outros membros. Sem apostas ou valor monetário. Novos comandos de RP e utilidades respondem privadamente; comandos antigos mantêm comportamento anterior. Não altera cargos do Discord nem restringe acesso ao servidor. Teste real no Discord ainda necessário.

## V0.5.1 (histórico)

Painéis Criar Servidor e Inspirar Servidor com instruções por seções. A referência não exige propriedade: o usuário deve participar do servidor e o Nyvox deve estar instalado. A lista mostra até 25 servidores em comum conhecidos, com confirmação de associação; o botão Informar ID permite selecionar qualquer outro servidor em comum. A consulta verifica associação novamente antes de aplicar, considera somente canais públicos para @everyone, usuário e bot, e até cinco cargos decorativos visíveis (hoisted), não gerenciados e não administrativos. Nunca copia permissões, membros ou atribuições. O destino continua restrito ao proprietário, sem apagar canais existentes.

## V0.5.0

Server Tools: crie dois canais no Mercado, por exemplo `🏗️・criar-servidor` e `✨・inspira-server`, e use `.criarservidor` e `.inspiraserver` respectivamente para publicar os painéis permanentes (requer Gerenciar servidor para publicar). Qualquer membro pode iniciar o fluxo privado. Escolha um modelo (comunidade, mercado, gaming, programação ou RP) ou um servidor próprio como referência, selecione um servidor próprio de destino com o bot instalado e confirme a prévia. Não cria uma nova guild: monta a estrutura de uma guild existente. Somente o proprietário de cada guild pode autorizar; até 25 servidores na seleção. Inspira Server usa somente categorias e canais de texto/voz visíveis para @everyone e para o bot, até 5 categorias/20 canais e 10 por categoria, nomes limitados a 80 caracteres, sem copiar cargos, mensagens, membros, permissões ou arquivos. Modelos incluem cargos decorativos sem permissões. Gerenciar canais é necessário no destino e Gerenciar cargos para modelos. Não concede administrador, não atribui cargos, não altera nem apaga itens existentes; ignora categorias com sobrescritas de permissões. Operação aditiva com limites, confirmação privada, sessão de 10 minutos e relatório de criação parcial. Requer teste em guild de teste antes de uso geral.

## V0.4.3

`.dashboard` abre painel web de consulta pessoal em https://nyvox-dashboard.vercel.app/. O botão pertence ao autor; o link é efêmero, com cópia dos dados virtuais do servidor no fragmento da URL (não enviado ao servidor web). O navegador remove o fragmento e limpa os dados após 10 minutos. É uma cópia informativa editável, não autenticação nem painel administrativo, e não permite alterar dados. Nenhum token Discord, ID de usuário ou servidor ou saldo real é enviado. `npm run check:live` verifica as cinco fontes públicas sem enviar mensagens; resultados de rede não comprovam execução na FadeHost. A BioX ainda não foi modificada.

## V0.4.2

Botão Copiar código: exibe apenas o código vigente em uma resposta efêmera, permitindo copiar pelo menu nativo do Discord (o bot não controla a área de transferência). Valida o proprietário, a origem privada da mensagem, a expiração e o hash do código, sem persistir o texto puro.

## V0.4.1

`.vincular` abre painel com botões e formulário de username; `.vincular username` abre painel com o perfil selecionado. A consulta e o código ocorrem em resposta efêmera ao clique, sem depender de DMs. Somente quem abriu o painel pode interagir com seus botões. O botão Confirmar código verifica a bio pública e o vínculo continua único. `.desvincular` confirma no canal sem expor códigos; slash responde em privado. Não exige novos slash commands para usar o painel de prefixo.

## V0.4.0

Primeira integração BioX, sem alterar o site: `.vincular username` gera código privado de 128 bits válido por 10 minutos. O usuário coloca o código temporariamente na bio pública e usa `.vincular` para confirmar. O Nyvox consulta apenas campos públicos via RLS com a chave pública anon da BioX; não recebe senhas ou tokens do usuário. O vínculo é único por conta Discord e ID de perfil, persistido no SQLite. `.biox [@membro]` mostra o perfil atual se publicado e o nível/XP local do servidor; `.desvincular` revoga o vínculo. Remova o código da bio após confirmação. Não há badge no site nem sincronização do XP com a BioX nesta etapa. Requer acesso HTTPS ao Supabase na hospedagem. O site atual e o banco remoto não foram alterados. Registre os slash commands novamente se desejar /biox, /vincular e /desvincular.

## V0.3.3

Correção de .say: autorização exclusivamente por ID dos três donos, sem depender de DISCORD_GUILD_ID. As permissões de canal e a auditoria interna permanecem. .recado continua restrito ao servidor oficial.

## V0.3.2

Monitor automático experimental de ofertas: a cada 30 minutos, verifica Xbox Wire, a seção pública de promoções do suporte do Discord, a loja Epic (Brasil) e os destaques de descontos da Steam (Brasil). Epic exige promoção ativa e desconto integral; Steam exige preço final zero e desconto de 100%, mas não confirma tipo de licença; Nitro anuncia artigos recém-criados (até 7 dias), sem garantir oferta gratuita ou elegibilidade. As fontes não documentadas podem mudar ou retornar erro; falhas ficam isoladas, sem anúncios inventados. A cobertura Steam é limitada aos destaques, e Nitro à seção consultada. Deduplicação persistida no SQLite, limite de três avisos por fonte por consulta, sem menções. O canal já configurado continua válido. Não resgata ofertas nem autentica contas de terceiros. O comando manual .oferta permanece disponível.

## V0.3.1

`.termo` apresenta os links oficiais dos Termos de Serviço, Diretrizes da Comunidade e Política de Privacidade do Discord, sem duplicar as regras locais do servidor. `.notificacoes` cria ou reutiliza #notificacoes e registra o canal para ofertas; restrito a donos do Nyvox ou membros com Gerenciar servidor. A criação requer Gerenciar canais para o bot; alternativamente crie o canal manualmente e use `.alertas ativar` dentro dele. Não altera permissões dos membros. A automação Xbox é experimental; Nitro, Epic e Steam são curados manualmente com `.oferta`.

`.say Olá!` envia uma mensagem normal, sem assinatura pública nem embed, e apaga o comando depois da publicação. Apenas os três donos podem usar, em qualquer servidor onde o bot estiver presente e autorizado a enviar mensagens. Menções não são disparadas, prévias de links são suprimidas e o histórico interno guarda autor, ação e data, não o texto. O Discord mantém a identificação APP e o horário padrão. Use Gerenciar mensagens no canal ou /say, que confirma em privado. .encerrar e .resortear sem código abrem menus com confirmação. Para banners de maior resolução, coloque os PNGs aprovados em assets/geral-nyvox.png, assets/recado-nyvox.png e assets/sorteio-nyvox.png. Os JPGs existentes continuam como fallback. O Discord define o tamanho máximo de exibição.

## V0.3.0

Prefixo exclusivo `.` (ex.: `.ajuda`); comandos de barra preservados. Economia: banco, missões, XP por atividade com intervalo de 1 minuto e teto diário, bio, conquistas e novos badges. Jogos: quiz, memória e jogo da velha (sessões de 10 minutos, não persistidas em reinícios). Sorteios: formulário interativo, contador atualizado na mensagem original, até 10 vencedores, encerramento antecipado e novo vencedor que exclui todos os vencedores anteriores. Exemplo: `.sorteio 2h 3v Badge especial`. Donos controlam sorteios, recados e ofertas. `.painel` e `.historico` exibem dados da equipe. `.promocoes` lista fontes oficiais; `.alertas ativar` define o canal, e `.oferta URL descrição` publica manualmente ofertas conferidas pela equipe nesse canal. O monitor experimental do Xbox Wire consulta o RSS oficial de Free Play Days a cada 30 minutos quando há canais configurados; ignora posts anteriores na primeira consulta e não repete links já enviados. Epic, Nitro e Steam continuam com links oficiais e curadoria manual, sem integração automática validada. Não há integração BioX nem dashboard web autenticado nesta versão. O painel da equipe usa mensagem privada ou interação efêmera. Imagens de perfil ainda são embeds. Site estático em site/; ainda precisa ser hospedado. Sem novas dependências. Antes do deploy execute npm run check e faça backup do SQLite.

## Instalação

Requer Node.js 24 ou superior e um aplicativo próprio no Discord. No portal de desenvolvedores, habilite Guild Install com os escopos bot e applications.commands e as permissões View Channels, Send Messages e Embed Links. Não conceda Administrator. Habilite apenas a intenção privilegiada Message Content na aba Bot para permitir o prefixo n. (presença e membros desativadas).

No diretório privado do Termux:

```sh
npm install
cp .env.example .env
chmod 600 .env
nano .env
npm audit
npm test
npm run typecheck
npm run register
npm start
```

Preencha DISCORD_TOKEN, DISCORD_CLIENT_ID e DISCORD_GUILD_ID no .env local. Nunca compartilhe o token. O registro dos comandos é específico ao servidor de teste. O bot permanece online enquanto o processo estiver executando.

## Comandos

/ajuda, /ping, /saldo, /daily, /pagar, /ranking, /perfil, /loja, /comprar, /inventario, /equipar, /jokenpo e /dado.

Todos os comandos também funcionam com o prefixo `.` (por exemplo, `.ajuda`, `.daily`, `.pagar @usuario 25`, `.comprar estrela` e `.jokenpo pedra`). O conteúdo das mensagens não é armazenado; somente comandos reconhecidos são executados.

## Novidades V0.2.3

Banners locais em JPEG: geral (ajuda, sobre e donos), recado e sorteio, extraídos das artes aprovadas. As informações dinâmicas são enviadas como embeds reais abaixo da imagem. Conceda Anexar arquivos nos canais em que deseja exibir os banners; sem essa permissão, o bot mantém o texto e os botões. Nenhuma hospedagem externa de imagens ou dependência nova.

## Novidades V0.2.2

Sorteios com `.sorteio 30m prêmio`, `.sorteio 2h prêmio`, `.sorteio 1d prêmio` ou `.sorteio 21:30 prêmio` (próximo horário de Brasília, UTC−3). Limite de 7 dias. Botão de participação, confirmação privada, lista com `.sorteios`, resultado automático e tentativa de desativar o botão original. Sorteios e recados continuam exclusivos dos donos. Para `.recado`, conceda Gerenciar mensagens apenas no canal de recados; a mensagem do comando é apagada após a publicação bem-sucedida. `/recado` publica separadamente e confirma em privado, sem exigir Gerenciar mensagens. Registre novamente os comandos de barra via npm run register. Não há novas dependências.

## Novidades V0.2.1

Central de ajuda por categorias, 23 comandos, perfil com ranking, loja e sorteios organizados, créditos Hz (fundador), JK e K4 (subdonos). Os IDs dos três donos e do servidor oficial já estão cadastrados como padrões no repositório privado; as variáveis NYVOX_OWNER_HZ_ID, NYVOX_OWNER_JK_ID, NYVOX_OWNER_K4_ID e DISCORD_GUILD_ID permitem configuração explícita. Sem IDs válidos, recados ficam bloqueados. Use `.recado Olá, comunidade!` ou `/recado mensagem:...` no servidor oficial. O recado é assinado pelo dono e não dispara menções. Execute npm run register para atualizar os comandos de barra. Não há novas dependências nem alterações destrutivas no banco.

## Novidades V0.2

Comandos novos (barra e n.): trabalho, semanal, caraoucoroa, adivinhar, sorteio, participar e sorteios. Sorteios gratuitos, sem cobrança ou apostas, criados exclusivamente pelos três donos autorizados, independentemente do cargo no servidor; qualquer membro elegível pode participar gratuitamente. Exemplo: `.sorteio 10 Badge especial`, depois `.participar CODIGO`. Resultado automático persistido em SQLite; o anúncio é tentado a cada 15 segundos, com nova tentativa após 5 minutos em caso de erro. As permissões de enviar mensagens e embeds precisam estar disponíveis no canal. Use prêmio simbólico, sem valor monetário. O código não exclui dados anteriores. Antes de atualizar na hospedagem, faça backup do banco e confirme que DATABASE_PATH aponta para o volume persistente. Rode `npm run register` para atualizar comandos de barra, depois reinicie uma única instância.

## Arquitetura

TypeScript, discord.js e SQLite local via node:sqlite. A economia utiliza transações atômicas, parâmetros SQL e isolamento por servidor. O banco fica em data/bot.sqlite por padrão. Para backup, pare o processo e copie o diretório data. Execute uma única instância; SQLite local não deve ser utilizado em filesystem efêmero. O .env, as dependências e o banco são ignorados pelo Git.

## Versão 0.1.2

Adicionado prefixo n. com a mesma lógica de comandos de barra e testes de interpretação. Ative Message Content no portal antes de iniciar.

## Versão 0.1.1

Migração para o repositório Nyvox e atualização de discord.js para 14.28.1, conforme a recomendação da auditoria npm da instalação anterior. A auditoria, a checagem de tipos e a conexão real precisam ser validadas após instalar as dependências atualizadas.

## Próximas versões

Alertas de promoções oficiais, dashboard e integração BioX. Tickets removidos do escopo.

Geração das tools: uma solicitação simultânea por membro, até três simultâneas no bot, 10 segundos entre sucessos e 60 tentativas por hora compartilhadas. Limites da Groq continuam valendo, com espera indicada separadamente.

A prévia principal abre o aplicativo real em uma moldura de celular no navegador, sem download. O simulador textual anterior não é mais apresentado em novos projetos; sessões antigas podem expirar normalmente. O Discord não incorpora HTML arbitrário em mensagens comuns.

### Prévia nativa Discord Activities (opcional)
Configure uma vez a aplicação Nyvox no Developer Portal: Activities > Settings > Enable Activities e plataformas suportadas (Android/iOS/web/desktop); OAuth2 > Redirects (o SDK gerencia o retorno; siga o guia oficial); Activities > URL Mappings prefixo `/` para o domínio HTTPS público que encaminha à porta NYVOX_ACTIVITY_PORT do processo do bot. Configure NYVOX_ACTIVITY_CLIENT_SECRET no ambiente privado da hospedagem (OAuth2 Client Secret, não o token do bot), NYVOX_ACTIVITY_ENABLED=true, e reinicie após npm install. A porta precisa ser exposta por um proxy HTTPS estável. Atividades não verificadas ficam limitadas a desenvolvedores/testadores; conclua a verificação para acesso geral. Não altere o Interactions Endpoint URL nem o token do bot. O botão Ver prévia chama launchActivity e vincula o rascunho ao usuário OAuth e à instância; outras pessoas da mesma Activity não recebem o projeto. O servidor só usa identify, não persiste access tokens e não executa código gerado. O ícone externo é omitido na Activity por restrições do proxy; a versão web permanece disponível. A configuração e o teste real dependem de acesso ao Developer Portal e da hospedagem. Guia: https://discord.com/developers/docs/activities/building-an-activity

A inicialização da Activity registra etapas e códigos de diagnóstico sem credenciais; se o esbuild nativo não estiver disponível, tenta o compilador WASM. A sincronização dos comandos globais preserva o Entry Point criado pelo Discord ao ativar Activities.

### Activity com HTTPS fixo (FadeHost + Vercel)
Para o Nyvox oficial, a ausência de `NYVOX_ACTIVITY_CLIENT_SECRET` no bot ativa automaticamente o serviço OAuth2 em `https://nyvox-activity-auth.vercel.app/api/exchange`. O segredo deve ser cadastrado como variável sensível `NYVOX_ACTIVITY_CLIENT_SECRET` somente na Vercel (produção) e exige reimplantação do serviço de autenticação. Na FadeHost, use `NYVOX_ACTIVITY_ENABLED=true` e `NYVOX_ACTIVITY_PORT=8080`; configure o mapeamento `/` para `nyvox.fadehost.app` no Discord. O bot continua verificando a identidade via Discord e a associação ao projeto/instância. Não envie códigos OAuth, tokens ou segredos em logs. O servidor local com segredo permanece compatível.

## App Builder Studio (40 melhorias)

1. 24 tipos de blocos (18 novos); 2. até 6 telas; 3. até 6 blocos por tela; 4. até 10 itens iniciais; 5. descrições de telas; 6. ícones de navegação; 7. cabeçalho hero; 8. cards soft/outline/flat/glass; 9. layout em pilha ou grade; 10. navegação bottom ou tabs; 11. 3 raios de borda; 12. densidade ajustável; 13. 3 famílias tipográficas; 14. animações opcionais; 15. respeito à redução de movimento; 16. tons de destaque por bloco; 17. progresso de checklist; 18. desmarcar todos; 19. busca de tarefas; 20. filtros de tarefas; 21. limpar concluídas; 22. contagem de caracteres nas notas; 23. limpar notas; 24. contador com valor inicial, passo e unidade; 25. meta com barra de progresso; 26. métricas; 27. gráficos de barras; 28. calculadora sem eval; 29. temporizador; 30. formulário local; 31. quiz; 32. acordeão; 33. flashcards; 34. orçamento local; 35. avaliação por estrelas; 36. lista pesquisável; 37. tabelas; 38. switches e sliders; 39. calendário com notas e hábitos diários; 40. navegação interna por botões e ZIP com fontes/manifesto.

Todos os componentes são declarativos, sem execução de código gerado pela IA. Dados do teste são locais; não há backend de aplicativos, APK compilado, autenticação dos apps gerados, pagamentos ou integrações externas. Links de prévia web grandes continuam limitados pelo tamanho de mensagens do Discord; nesses casos use a Activity ou ZIP. Rascunhos anteriores continuam compatíveis.
### Anti-scam (expulsão por mensagem em canal configurado)
`.antiscam ativar #anti-scam` (ou `.antiscam #anti-scam`) publica aviso e ativa a proteção exclusivamente para aquele ID de canal. `.antiscam status` consulta e `.antiscam desativar` desliga. Exige Gerenciar servidor e Expulsar membros para configurar. O bot precisa Expulsar membros, Ver canal, Ler histórico e Enviar mensagens, e seu cargo deve ficar acima do membro. Bots, webhooks, donos e moderadores são isentos. Qualquer mensagem de membro comum no canal causa kick, inclusive mensagem sem texto; não é análise de conteúdo. Configuração por servidor persistida em SQLite. O registro de expulsão é feito no audit log nativo do Discord e pelos logs administrativos já configurados. A exclusão da mensagem é opcional conforme permissão. Não adiciona slash command (limite atual de 100).

O anti-scam publica aviso ampliado e registra publicamente cada kick bem-sucedido no canal configurado, sem notificar a menção. Execute novamente `.antiscam ativar #canal` para atualizar o aviso existente (busca nas 50 mensagens recentes; publica outro se não encontrar). Não acusa o membro de golpe: registra somente a violação da regra do canal.

### Limpeza de comandos do fundador
Mensagens de comandos de prefixo reconhecidos enviadas pela conta configurada em `NYVOX_OWNER_HZ_ID` são apagadas após o processamento, inclusive erros de argumentos. As respostas públicas do bot são independentes, sem referência à mensagem original. Exige Gerenciar mensagens no canal; mensagens comuns, comandos desconhecidos, outros membros e o atendimento humano de tickets não são afetados. Os comandos especiais que já tinham limpeza mantêm seu comportamento. Slash commands seguem a apresentação nativa do Discord. Logs administrativos continuam ativos.

### Vexora — Showcase, Sugestões e Eventos
Publicação exclusiva dos donos do Nyvox com Gerenciar servidor. Use `.showcase`, `.sugestoes` e `.eventos` no canal de texto correspondente (Gerenciar mensagens, Anexar arquivos, Ver canal, Ler histórico e Enviar mensagens para o bot). Banners próprios, Components V2, exclusão do comando. Repetir no mesmo canal atualiza o painel anterior. Membros enviam projetos e sugestões por modal, curtidas e votos persistem no SQLite; 10 minutos entre publicações por tipo, 1 voto por membro (clicar novamente remove), moderação autorizada. Links de projetos HTTPS e imagens de anexos do Discord, que podem expirar. Não é verificação de segurança dos links. Eventos automáticos começam DESATIVADOS: `.eventos diario 19:00` e `.eventos semanal sab 19:00` (dias dom/seg/ter/qua/qui/sex/sab), `.eventos status`, `.eventos desativar`. Horário Brasília. Quiz diário e desafio semanal com quatro alternativas, janela de uma hora, uma resposta por pessoa, 25/50 moedas virtuais por acerto sem duplicar crédito. Agendador roda no próprio bot a cada 30 segundos, tenta publicar até 15 min após o horário, não recupera eventos antigos perdidos por indisponibilidade. Não publica em tickets/anti-scam. Nenhuma configuração ativada automaticamente na implantação.

### Solicitações de eventos da comunidade
Repita `.showcase`, `.sugestoes` e `.eventos` nos canais originais para atualizar os painéis sem apagar publicações. Crie um canal privado `eventos-pendentes` (negue Ver canal a @everyone, permita acesso a Hz/JK/K4 e ao Nyvox) e execute `.eventos analise #eventos-pendentes`. Membros podem usar Solicitar evento pelo painel Eventos ou `.sorteio` sem argumentos. Propostas incluem nome, descrição, prêmio e observações; uma pendência por membro, intervalo de 10 minutos. Apenas donos com Gerenciar servidor decidem. Confirmação e decisão são enviadas por DM; Minhas solicitações mostra o estado caso DMs estejam fechadas. Aprovados são anunciados com inscrições por botão, encerramento pelos donos. Prêmios externos e resultado são organizados manualmente pela equipe; a solicitação não cria cobrança, compra ou sorteio automático. Sorteios tradicionais da equipe e quizzes agendados continuam disponíveis. Fila persistente e tentativa de publicação a cada 30 segundos.

### Moderação e logs por prefixo
`.up @membro @cargo` (ou ID/nome exato do cargo), `.ban @membro [motivo]`, `.kick @membro [motivo]`, `.warn @membro [motivo]` (advertência persistente sem punição automática), `.fakeban @membro [motivo]` (simulação explícita, não bane). Aceitam ID do membro. Requerem permissões nativas correspondentes, hierarquia do executor e do Nyvox, proteção dos donos, Gerenciar mensagens no canal. O comando autorizado é apagado antes da ação; erros por DM e resultados em mensagem independente. `.logs configurar @Staff, @Suporte` (até 8 cargos, ID ou nome separados por vírgula), `.logs status`, `.logs desativar`; mantêm a validação de canais privados na categoria Logs e os slash commands. Casos persistentes em SQLite; ban/kick/warn no canal punições e up/fakeban em logs. Sem duplicar o registro nativo das ações marcadas pelo Nyvox. Nenhuma permissão é concedida automaticamente ao bot.

`.mute @membro 10m [motivo]` aplica timeout nativo por 1s a 28d (s/m/h/d, números sem unidade em minutos). `.unmute @membro [motivo]` remove um timeout ativo. Ambos exigem Moderar membros e Gerenciar mensagens, seguem as proteções de hierarquia, registram o caso no SQLite e em punições, sem duplicar auditoria nativa. O Discord encerra o timeout automaticamente mesmo se o bot reiniciar.
