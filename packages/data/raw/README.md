# Dados brutos de clubes e competições (pesquisa)

O script `scripts/build-world.ts` gera `dist/world.json` a partir da pesquisa e dos snapshots em `raw/ea/`.

## EA SPORTS FC 27

- `ea/fc27.json`: elencos, overall, potencial e números de camisa do [FC Career Manager](https://fccareermanager.app/fc27/teams), atualização de **15/12/2026**. Cada elenco registra o link da página de origem.
- Para os atributos detalhados, o snapshot usa a [exportação das notas públicas da EA de 12/09/2026](https://www.kaggle.com/datasets/mikedpad/ea-sports-fc27-player-ratings), cruzada por ID do atleta. Quem entrou depois dessa exportação usa os atributos da própria atualização de dezembro.
- Os clubes brasileiros mantêm os elencos pesquisados. As equipes brasileiras genéricas das competições da CONMEBOL têm jogadores fictícios; [Bahia](https://fccareermanager.app/fc27/teams/1598/bahia) e [Botafogo](https://fccareermanager.app/fc27/teams/517/botafogo) têm atletas reais no snapshot. A seção `ratings` complementa a pesquisa com notas do FC 27 para os atletas identificados por nome e nascimento (ou idade).
- Os arquivos do FC 26 são usados como referência histórica quando falta cobertura no FC 27. Clubes sem dados de elenco continuam usando a geração do simulador.

## Clube: `data-src/clubs/<id>.json`

`id`: slug minúsculo ASCII com hífens do nome mais comum do clube (ex.: `flamengo`, `atletico-mg`, `athletico-pr`, `red-bull-bragantino`, `river-plate`, `boca-juniors`, `atletico-nacional`, `liga-de-quito`, `penarol`).

```jsonc
{
  "id": "flamengo",
  "name": "Flamengo",              // nome de exibição
  "shortName": "FLA",              // 3 letras
  "country": "BRA",                // código FIFA do país
  "state": "RJ",                   // UF (só clubes brasileiros)
  "tier": "A",                     // "A" (Série A), "B", "C", "D" ou "foreign"
  "colors": { "primary": "#c4161c", "secondary": "#000000" },
  "coach": "Filipe Luís",          // técnico atual
  "stadium": "Maracanã",
  "formation": "4-3-3",            // UMA destas: 4-4-2, 4-3-3, 4-2-3-1, 4-1-2-1-2, 3-5-2, 3-4-3, 5-3-2, 5-4-1
  "tactics": { "mentality": 1, "pressing": 4, "tempo": 4, "width": "wide", "passingStyle": "short", "defensiveLine": "high", "style": "balanced" },
  "asOf": "2026-12",               // data do elenco
  "sources": ["https://..."],      // de onde veio elenco/ratings/técnico
  "players": [
    // position: GK, CB, LB, RB, CDM, CM, CAM, LM, RM, LW, RW, ST
    // overall: rating do EA SPORTS FC quando disponível. Atributos = as 6 notas de face do FC (PAC, SHO, PAS, DRI, DEF, PHY).
    // Goleiros: coloque os atributos de face de linha como 0; o overall vira a nota de goleiro.
    // stamina: atributo "Stamina" do FC se achar; senão estime (60–90).
    // estimated: true quando a nota foi estimada (pela média do elenco, idade e valor de mercado).
    { "name": "Agustín Rossi", "number": 1, "position": "GK", "age": 30, "overall": 80, "pace": 0, "shooting": 0, "passing": 0, "dribbling": 0, "defending": 0, "physical": 0, "stamina": 70 }
  ],
  // 11 nomes, EXATAMENTE como em players, na ordem dos slots da formação:
  // 4-4-2  = GK,RB,CB,CB,LB,RM,CM,CM,LM,ST,ST
  // 4-3-3  = GK,RB,CB,CB,LB,CM,CDM,CM,RW,ST,LW
  // 4-2-3-1= GK,RB,CB,CB,LB,CDM,CDM,RM,CAM,LM,ST
  // 4-1-2-1-2 = GK,RB,CB,CB,LB,CDM,CM,CM,CAM,ST,ST
  // 3-5-2  = GK,CB,CB,CB,RM,CM,CDM,CM,LM,ST,ST
  // 3-4-3  = GK,CB,CB,CB,RM,CM,CM,LM,RW,ST,LW
  // 5-3-2  = GK,RB,CB,CB,CB,LB,CM,CM,CM,ST,ST
  // 5-4-1  = GK,RB,CB,CB,CB,LB,RM,CM,CM,LM,ST
  "lineup": ["Agustín Rossi", "..."]
}
```

Regras:
- Elenco principal atual (22–30 jogadores nos clubes da Série A; 18–25 nos estrangeiros). Números de camisa reais e sem repetição.
- A posição de cada jogador deve ser a que ele realmente joga e casar com o slot onde ele está no `lineup`.
- `lineup` = escalação titular mais usada recentemente pelo técnico atual.

## Competições: `data-src/competitions/<ano>.json`

Ver o formato no próprio arquivo gerado pela pesquisa de competições.
