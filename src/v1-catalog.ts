export const V1_GROUPS=[
  {
    "id": "cidade",
    "title": "🏙️ Economia RP",
    "items": [
      [
        "economia",
        "Publique a central de economia",
        ""
      ],
      [
        "entrarcidade",
        "Ative seu personagem de RP",
        ""
      ],
      [
        "saircidade",
        "Desative seu personagem de RP",
        ""
      ],
      [
        "cidade",
        "Veja sua situação na cidade",
        ""
      ],
      [
        "profissao",
        "Escolha uma profissão",
        "job"
      ],
      [
        "expediente",
        "Receba o salário da profissão",
        ""
      ],
      [
        "crime",
        "Missão fictícia de risco contra NPC",
        ""
      ],
      [
        "assaltar",
        "Desafio fictício contra NPC",
        ""
      ],
      [
        "prisao",
        "Veja o tempo de prisão virtual",
        ""
      ],
      [
        "fianca",
        "Pague a fiança virtual",
        ""
      ],
      [
        "fugir",
        "Resolva um desafio de fuga fictício",
        ""
      ],
      [
        "fichacriminal",
        "Veja o histórico do personagem",
        ""
      ],
      [
        "procurados",
        "Ranking de ocorrências fictícias",
        ""
      ],
      [
        "patrulha",
        "Realize uma missão de patrulha",
        ""
      ],
      [
        "reabilitar",
        "Reduza ocorrências com serviço comunitário",
        ""
      ]
    ]
  },
  {
    "id": "arsenal",
    "title": "🎒 Inventário RP",
    "items": [
      [
        "arsenal",
        "Veja os equipamentos fictícios da loja",
        ""
      ],
      [
        "compraritem",
        "Compre equipamento de RP",
        "item"
      ],
      [
        "venderitem",
        "Venda um equipamento de RP",
        "item"
      ],
      [
        "mochila",
        "Veja os equipamentos adquiridos",
        ""
      ],
      [
        "armar",
        "Equipe um item de combate fictício",
        "weapon"
      ],
      [
        "desarmar",
        "Retire o equipamento ativo",
        ""
      ],
      [
        "arma",
        "Veja o equipamento ativo",
        ""
      ],
      [
        "protecao",
        "Equipe um item de proteção fictício",
        "armor"
      ],
      [
        "municao",
        "Consulte seus recursos de combate virtuais",
        ""
      ],
      [
        "recarregar",
        "Reponha recursos virtuais do equipamento",
        ""
      ]
    ]
  },
  {
    "id": "utilidades",
    "title": "🧰 Utilidades",
    "items": [
      [
        "avatar",
        "Veja o avatar de um usuário",
        "user"
      ],
      [
        "userinfo",
        "Veja informações públicas de um usuário",
        "user"
      ],
      [
        "serverinfo",
        "Veja informações do servidor atual",
        ""
      ],
      [
        "patrimonio",
        "Veja a soma da carteira e banco",
        ""
      ],
      [
        "rankxp",
        "Classificação por XP",
        ""
      ],
      [
        "timestamp",
        "Crie um horário dinâmico do Discord",
        "date"
      ],
      [
        "escolher",
        "Sorteie uma opção de texto",
        "text"
      ],
      [
        "contador",
        "Conte caracteres e palavras",
        "text"
      ],
      [
        "reverter",
        "Inverta um texto",
        "text"
      ],
      [
        "maiusculas",
        "Transforme texto em maiúsculas",
        "text"
      ],
      [
        "minusculas",
        "Transforme texto em minúsculas",
        "text"
      ],
      [
        "hexcor",
        "Visualize uma cor hexadecimal",
        "color"
      ]
    ]
  },
  {
    "id": "aventuras",
    "title": "🎮 Aventuras",
    "items": [
      [
        "pesca",
        "Pesque e ganhe moedas virtuais",
        ""
      ],
      [
        "minerar",
        "Minere e ganhe moedas virtuais",
        ""
      ],
      [
        "explorar",
        "Explore um cenário fictício",
        ""
      ],
      [
        "entrega",
        "Faça uma entrega virtual",
        ""
      ],
      [
        "coletar",
        "Colete recursos virtuais",
        ""
      ],
      [
        "mensal",
        "Resgate recompensa mensal virtual",
        ""
      ],
      [
        "metas",
        "Veja o progresso da sua cidade",
        ""
      ]
    ]
  }
] as const;
export const V1_COMMANDS=V1_GROUPS.flatMap(g=>g.items.map(([name,description,option])=>({name,description,option})));
export const JOBS={entregador:{name:'📦 Entregador',pay:65},minerador:{name:'⛏️ Minerador',pay:80},pescador:{name:'🎣 Pescador',pay:70},guarda:{name:'🛡️ Guarda',pay:85}} as const;
export const RP_ITEMS={taco:{name:'🏏 Taco virtual',price:100,kind:'weapon',power:1},pistola:{name:'🔫 Pistola de RP',price:300,kind:'weapon',power:2},revolver:{name:'🔫 Revólver de RP',price:500,kind:'weapon',power:3},colete:{name:'🦺 Colete virtual',price:200,kind:'armor',power:1},escudo:{name:'🛡️ Escudo virtual',price:350,kind:'armor',power:2}} as const;
export const RP_ACTIVITIES={expediente:{minutes:60,coins:0},pesca:{minutes:30,coins:45},minerar:{minutes:45,coins:65},explorar:{minutes:60,coins:80},entrega:{minutes:30,coins:50},coletar:{minutes:20,coins:25},mensal:{minutes:43200,coins:1200},patrulha:{minutes:60,coins:75},reabilitar:{minutes:1440,coins:0},crime:{minutes:60,coins:100},assaltar:{minutes:90,coins:150}} as const;
