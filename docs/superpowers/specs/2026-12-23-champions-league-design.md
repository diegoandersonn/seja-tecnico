# Champions League (fase de liga única) — design

Data: 23/12/2026 · Projeto: Seja Técnico (modo carreira)

## Intenção

O simulador cobre o futebol brasileiro e o continental sul-americano
(Libertadores, Sul-Americana, Recopa) e fecha com a Intercontinental, mas não
tem a principal competição de clubes da Europa. A Champions League também é
um bom caso de teste para o motor: ela usa, desde 2024/25, um formato que o
motor ainda não tem — uma fase de liga única (não grupos, não todos-contra-
todos), com potes de força e repescagem antes do mata-mata.

## Objetivos

- Nova competição `champions-league`, reaproveitando a infraestrutura de
  elenco estrangeiro já existente (times europeus pela base da EA FC26).
- Fase de liga: 36 clubes, 4 potes de 9 (por força), cada clube joga 2 times
  de cada pote (1 em casa, 1 fora) = 8 jogos, evitando confronto entre clubes
  do mesmo país sempre que der.
- Classificação: 1º–8º avançam direto às oitavas; 9º–24º disputam a
  repescagem (mata-mata ida e volta, 9ºx24º, 10ºx23º...); 25º–36º são
  eliminados.
- Oitavas, quartas, semi e final: mata-mata ida e volta (final em jogo único,
  campo neutro), reaproveitando o tipo `knockout` que já existe.
- Fora do escopo: ligas europeias simuladas (Alemanha, Itália, França,
  Holanda etc.) alimentando vagas dinamicamente — os participantes ficam
  fixos ano a ano, como já são Premier League, LaLiga e a própria
  Intercontinental hoje. Entra como trabalho futuro se um dia quiserem a
  Champions "viva" (times trocando pelo desempenho nas ligas de origem).

## Restrições do projeto

- Monorepo: motor em `packages/engine` (tipos em `world/types.ts`, fases em
  `world/competition.ts`, agendamento round-robin em `league.ts`), dados reais
  em `packages/data` (`raw/competitions/*.json`, `scripts/build-world.ts`),
  site em `apps/web` (`components/career/CompetitionView.tsx`,
  `CareerHome.tsx`).
- `startPhase(c, comp, idx, rng)` hoje não recebe `WorldData`: só conhece ids
  de clube, não país nem força. Os chamadores (`createWorldCareer`,
  `recordResult`, `advance`, `endSeason`, via `startReadyPhases`) já têm
  `world` em escopo.
- `PhaseDef` é uma união discriminada (`league` | `groups` | `knockout`); a UI
  (`CompetitionView.tsx`, `CareerHome.tsx`) já renderiza `ph.table`/`ph.groups`/
  `ph.ties` de forma genérica, só decide o "corte" de quem classifica
  olhando `def.type`.
- `EntrantRef` já suporta `{ comp, phase, rank }` (vaga por posição) e
  `{ comp, phase, pick: "winners" | "losers" }`; `fixedTies` já aceita
  `EntrantRef` nos dois lados (não só ids literais).
- `deriveSeason` (virada de temporada) só reembaralha competições ligadas à
  carreira do Brasil (Libertadores, Sul-Americana, Supercopa, Recopa,
  Intercontinental). Com participantes fixos, a Champions não precisa de
  nenhuma entrada nova ali.

## Abordagens consideradas

1. **Novo tipo de fase `swiss`, reaproveitando o método do círculo do
   `roundRobin` (escolhida).** `roundRobin(clubs, false)` já gera `n-1`
   rodadas, cada uma um pareamento perfeito; para 8 jogos por clube, geram-se
   as rodadas normalmente dentro de cada "bloco" de potes (ver abaixo) e
   usa-se diretamente a função existente. Reaproveita toda a lógica de tabela,
   classificação (`qualifiers`/`resolveRef`) e UI que já existe para `league`.
2. **Modelar como 4 grupos de 9 (tipo `groups` existente).** Mais simples de
   implementar (zero código novo), mas não é o formato real: dentro de um
   grupo de 9 os clubes jogariam todos contra todos (8 jogos, mas contra os
   mesmos rivais todo ano, sem a mistura de potes). Descartada por fugir
   demais do pedido (formato real).
3. **Pareamento genérico por grafo aleatório sem respeitar potes.** Mais fácil,
   mas o usuário pediu fidelidade aos potes e à restrição de país. Descartada.

Escolhida a 1, com o algoritmo de pareamento detalhado abaixo.

## Decisões do usuário

- **Potes fiéis**: 4 potes de 9 por força (`ClubMeta.strength`), 2 jogos por
  pote (1 casa, 1 fora), evita mesmo país quando der (best-effort, sem
  garantia absoluta — ver limitações).
- **Participantes fixos** todo ano (edição real atual), sem depender de ligas
  europeias simuladas. Reavaliar depois se um dia entrar a opção B (ligas
  dinâmicas).

## O design

### Tipos (`packages/engine/src/world/types.ts`)

```ts
export interface SwissPhaseDef extends PhaseBase {
  type: "swiss";
  clubs: EntrantRef[];
  gamesPerClub: number; // 8
  /** quantos avançam direto (1º..N) para a fase seguinte */
  advanceDirect: number; // 8
  /** quantos entram na repescagem (N+1..M), M - N precisa ser par */
  playoffPool: number; // 16 (9º a 24º)
}

export type PhaseDef = LeaguePhaseDef | GroupsPhaseDef | KnockoutPhaseDef | SwissPhaseDef;
```

`ph.table` guarda a classificação única, igual a `league` — nenhuma mudança
no shape de `PhaseState`.

### Sorteio da fase de liga (`packages/engine/src/swiss.ts`, novo arquivo)

```ts
export function swissPairing(
  clubs: string[],       // já ordenados por força, pote 1 primeiro
  gamesPerClub: number,  // 8
  countryOf: (id: string) => string | undefined,
  rng: Rng,
): [string, string][][] // rodadas, cada uma um array de [mandante, visitante]
```

- Divide `clubs` em `gamesPerClub / 2` potes de tamanho igual
  (`clubs.length / (gamesPerClub / 2)`; para 36 clubes e 8 jogos, 4 potes de
  9).
- Para cada par de potes (incluindo um pote consigo mesmo: 1x1, 1x2, 1x3,
  1x4, 2x2, 2x3, 2x4, 3x3, 3x4, 4x4), gera um "grafo 2-regular" entre os dois
  grupos (cada clube se liga a exatamos 2 do outro grupo — ou do mesmo grupo,
  no caso potextra-pote): construção por deslocamento circulante
  (`clube i do pote A` ↔ `clube (i+k) mod 9 do pote B`, para dois valores de
  `k` sorteados), com mando de campo metade para cada lado.
- **Correção de país**: depois de montado, se dois clubes do mesmo país
  caíram juntos, tenta até N trocas aleatórias de aresta com outro par do
  mesmo bloco de potes que não crie um país repetido nem um confronto
  duplicado. Sem solução em N tentativas, deixa como está (loga mas não
  trava o jogo — é uma aproximação, não o sorteio oficial).
- Devolve as rodadas no mesmo formato de `roundRobin`, prontas para
  `startPhase` gerar os `Fixture[]` (reaproveita `spreadDates`,
  `scheduleWithRest` como as fases `league`/`groups` já fazem).

### `competition.ts`

- `startPhase`: novo ramo para `def.type === "swiss"`, chamando
  `swissPairing` em vez de `roundRobin`. Único efeito colateral de plumbing:
  `startPhase` passa a receber um `countryOf` (ou o próprio `world`, a
  decidir na implementação) — threading mínimo, os 3 chamadores de
  `startReadyPhases` já têm `world` em escopo.
- `qualifiers()`: tratar `"swiss"` igual a `"league"` (top `advanceDirect`
  pela tabela).
- `resolveRef()` (`rank`): tratar `"swiss"` igual a `"league"` (permite os
  `fixedTies` da repescagem referenciarem `{ comp, phase, rank: 9..24 }`).

### Fases da competição (dados)

```
0. Fase de liga        → swiss, 36 clubes, 8 jogos
1. Repescagem          → knockout, 2 pernas, fixedTies:
                          [{rank:9},{rank:24}], [{rank:10},{rank:23}], ...
                          [{rank:16},{rank:17}]  (8 confrontos)
2. Oitavas de final    → knockout, 2 pernas,
                          entrants: [{comp, phase:0}]  (classificados 1º-8º, direto)
                          fromPrevious: true            (os 8 vencedores da repescagem)
3. Quartas de final    → knockout, 2 pernas
4. Semifinal           → knockout, 2 pernas
5. Final               → knockout, 1 perna, campo neutro
```

A mistura dos 8 diretos com os 8 da repescagem nas oitavas usa `pairUp`
("seeded" se a fase anterior for repescagem — hoje só ativa "seeded" quando
`prevDef.type === "groups"`; precisa estender essa condição para também
cobrir "veio de uma fase swiss direto + uma fase de repescagem", senão corre
o risco de dois diretos se enfrentarem nas oitavas, o que não acontece na
Champions real).

### Limitações conhecidas (documentar no código, não é bug)

- O sorteio não é idêntico ao da UEFA (que usa pote fixo e Opta), é uma
  aproximação por potes de força + correção de país best-effort.
- Participantes fixos: não há promoção/queda entre temporadas simuladas
  (igual à Intercontinental/Premier League hoje).

## Plano de entrega (PRs separados)

1. **Motor**: tipos + `swissPairing` + wiring em `competition.ts` (threading
   de país) + testes unitários (todo clube com exatamente `gamesPerClub`
   jogos, metade casa/metade fora ±1, sem jogo duplicado, sem auto-confronto,
   país repetido só em casos extremos documentados no teste).
2. **Dados**: clubes europeus (países além de ENG/ESP/POR) em
   `COUNTRY_STRENGTH`, elenco pela base da EA, `foreign-clubs.json` com os 36
   participantes reais da edição atual, `raw/competitions/*.json` com a
   competição `champions-league`.
3. **UI**: `CompetitionView.tsx`/`CareerHome.tsx` — corte de destaque
   (`qualify`) para `"swiss"` com duas faixas (classificação direta e
   repescagem), e ajuste do `pairUp` nas oitavas.
