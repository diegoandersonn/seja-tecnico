# Contratos dos jogadores — design

Data: 22/12/2026 · Projeto: Seja Técnico (modo carreira)

## Intenção

Hoje o elenco não custa nada para manter: o orçamento só serve para comprar,
e um jogador fica no clube para sempre. Os contratos criam decisões de gestão
que faltam ao modo carreira:

1. **Renovar** os jogadores antes que o contrato acabe, ou perdê-los de graça.
2. **Respeitar um teto salarial**: não dá para encher o elenco de salários
   caros.
3. **Dar aumentos conforme o jogador**: o titular em alta pede mais, o reserva
   aceita menos (ou quer sair).
4. **Contratar jogadores livres** (contrato encerrado) pagando só salário,
   sem taxa de transferência.

Isto também é a base do próximo projeto, a melhoria de compra e venda com
"times interessados", que vai depender de salário e tempo de contrato.

## Objetivos

- Todo jogador de um elenco salvo na carreira tem um contrato guardado:
  salário mensal e ano de término.
- Cada clube tem um **teto de folha mensal**, separado da verba de
  transferências (o `budget` atual).
- Renovação e contratação passam por uma **negociação curta** de até 3
  rodadas.
- Contratos vencidos geram **jogadores livres**, que qualquer clube pode
  contratar.
- Carreiras já existentes ganham contratos ao serem abertas, sem perder nada.
- Funciona no multiplayer: cada técnico tem o seu teto e as suas negociações.

## Fora do escopo (fica para "compra e venda")

- Propostas de outros clubes pelos jogadores do usuário e "times
  interessados".
- Pré-contrato: outro clube assinar com um jogador do usuário no último ano.
- Negociação de taxa de transferência (o preço de compra continua fixo, como
  hoje).
- Transferências entre dois técnicos humanos.
- Bônus, luvas, cláusulas de rescisão e multas contratuais detalhadas.

## Anti-objetivos (seria fracasso mesmo funcionando)

- Contratos que mudam sozinhos em carreiras em andamento quando uma fórmula
  for ajustada. O que está salvo é o que vale.
- Negociação demorada ou burocrática: precisa ser 1 a 3 cliques por jogador.
- Quebrar a economia atual (premiações e preços de compra continuam iguais;
  a folha não sai da verba de transferências).
- Pesar o save de forma perceptível: o orçamento é de até ~200 KB a mais por
  carreira.
- Deixar o usuário sem saída: se a folha ficar acima do teto (ex.: o teto
  caiu), ele precisa de um caminho para voltar (vender ou rescindir).

## Restrições do projeto

- Monorepo: motor em `packages/engine` (regras puras, testadas com vitest),
  API Hono em `apps/api` (aplica ações e salva o estado `WorldCareer` como
  jsonb), site Next em `apps/web`.
- O estado da carreira é um objeto `WorldCareer` salvo inteiro. Os 75 clubes
  com elenco real (1.961 jogadores) ficam em `c.squads` desde a criação; os
  outros 242 clubes têm elenco gerado de forma determinística por `squadOf` e
  só entram em `c.squads` ao fim da primeira temporada (`endSeason` reescreve
  todos). No total, 6.317 jogadores.
- Ações do usuário passam por `apps/api/src/game/actions.ts` (tipos em
  `apps/web/src/lib/career-api.ts`, `CareerAction`). O multiplayer usa
  `managerState`/`withManager` para os dados privados de cada técnico
  (`ClubManagerState`, que já guarda o `budget` de cada um).
- O tempo passa por `moveDate` → `passTime` (aniversários e evolução mensal);
  as janelas de transferência são 1º jan–31 mar e 1º jul–31 ago
  (`isTransferWindowOpen`). A temporada termina em `endSeason` (dezembro).
- Valor de mercado: `playerValue(p)` (overall e idade), em milhões. O preço de
  compra é 1,3× o valor; a venda paga 0,9×.

## Abordagens consideradas

1. **Tabela de contratos no save (escolhida).**
   `c.contracts[playerId] = [salárioMensal, anoTérmino]`. Toda regra lê um
   lugar só, e o que está salvo é exatamente o que vale. Custa ~190 KB a mais
   com todos os jogadores do mundo.
2. **Contrato calculado + só exceções salvas.** Save menor, mas ajustes de
   fórmula mudariam contratos em andamento e o salário "padrão" seguiria o
   overall atual, não o da assinatura. Descartada por esses riscos.
3. **Contrato dentro de cada `Player`.** Viaja com o jogador sozinho, mas
   obriga a gravar todos os 317 elencos no save desde o primeiro dia (~1,6
   MB). Descartada pelo peso.

O usuário escolheu a 1.

## Decisões do usuário

- **Duas verbas separadas** (modelo do modo carreira do FIFA/EA FC): a verba
  de transferências (o `budget` atual) e um teto de folha mensal. Contratar ou
  renovar acima do teto é **bloqueado**. A folha **não** é descontada do
  caixa.
- **Negociação curta (até 3 rodadas)**: o usuário propõe salário e duração; o
  jogador aceita, recusa ou faz contraproposta. Se a negociação falhar, o
  jogador cumpre o contrato e sai livre ao fim dele (ver regra de bloqueio
  abaixo).
- **Todo jogador do mundo tem contrato**, não só os do usuário.
- **Armazenamento**: abordagem 1 acima.

## O design

### Dados

- `WorldCareer.contracts?: Record<string, [wage: number, until: number]>`
  - `wage`: salário mensal em milhões (mesma unidade do `budget`), com 2 casas
    (R$ 10 mil = 0,01).
  - `until`: último ano do contrato; ele termina no `endSeason` desse ano.
  - Um contrato novo (renovação ou assinatura) de `N` anos vale até
    `ano atual + N`: a temporada em curso é um bônus e `N` conta as
    temporadas completas seguintes. Ex.: renovar em 2026 por 3 anos → até
    2029. *Chamada minha, para a duração ser fácil de explicar na tela.*
- `WorldCareer.freeAgents?: Player[]`: jogadores sem clube (contrato
  encerrado e não renovado). O contrato deles sai da tabela; ganham um novo
  ao assinar.
- `ClubManagerState` (por técnico humano) ganha:
  - `wageCap: number`: teto de folha mensal.
  - `negotiations?: Record<string, Negotiation>`: negociações em andamento ou
    encerradas recentemente com cada jogador.
- `Negotiation`: `{ kind: "renew" | "sign"; clubFrom?: string; ask: [wage,
  years]; round: number; lockedUntil?: string }`. O pedido (`ask`) é
  calculado uma vez, no início da negociação, e guardado: repetir a
  requisição não sorteia outro pedido.
- `WorldCareer.wageCaps?: Record<string, number>`: teto dos clubes só de IA,
  gravado quando o clube ganha contratos (folha nesse momento × 1,10). Fica
  guardado para não crescer a cada contratação. ~317 números.

### Geração inicial dos contratos

- `ensureContracts(world, c)`: dá contrato a qualquer jogador de `c.squads`
  que ainda não tenha. É chamada na criação da carreira, ao abrir uma carreira
  antiga (migração) e depois que `endSeason` grava os elencos gerados. Os
  clubes gerados ganham contratos quando entram em `c.squads`.
- **Salário base** de um jogador = função do `playerValue` (mais alto para
  quem vale mais), com piso. Meta de calibração: o titular médio de um time da
  Série A ganha algo entre 0,15 e 0,40 mi/mês, e uma estrela de overall 85+
  ganha perto de 1 mi/mês. A fórmula exata fica com quem construir, desde que
  bata essas metas e tenha teste.
- **Duração**: sorteada entre 1 e 5 anos com a semente da carreira,
  inclinada pela idade: jovens mais longos, 31+ com 1 a 2 anos.
  Distribuição alvo: cerca de 20% dos jogadores vencem a cada temporada.
- Nada disso é recalculado depois: uma vez salvo, só muda por renovação,
  assinatura ou rescisão.

### Teto de folha

- **Folha** de um clube = soma dos `wage` dos jogadores do elenco.
- **Teto inicial** de um técnico = folha inicial × 1,10 (10% de folga para
  começar), arredondado. A migração usa a mesma regra com a folha do momento.
- **No fim da temporada** o teto é revisto pela campanha na liga: campeão e
  G4 +10%, meio de tabela igual, zona de rebaixamento −10%. Quem cai de
  divisão tem o teto × 0,7; quem sobe, × 1,3. Os fatores se multiplicam. Vale
  para técnicos humanos e clubes da IA. *Chamada minha; ajustável.*
- **O teto bloqueia**: comprar, contratar livre ou renovar só é permitido se
  `folha − salário atual do jogador (se for renovação) + salário novo ≤
  teto`. A mensagem de erro diz quanto falta.
- **Acima do teto** (por exemplo, depois que ele caiu), os contratos atuais
  continuam valendo, mas nenhum salário novo entra até a folha caber.
- **Saída: rescisão.** O usuário pode rescindir o contrato de um jogador. O
  jogador vira livre, e o clube paga, da verba de transferências, 50% dos
  salários que faltariam até o fim do contrato. Valem os mesmos mínimos da
  venda (18 jogadores, 2 goleiros). *Chamada minha, para cumprir o
  anti-objetivo "não deixar o usuário sem saída".*

### Negociação (renovação e contratação)

- **Quando pode renovar**: quando faltam até 2 temporadas para o fim do
  contrato (`until − ano atual ≤ 1`). Fora disso, o jogador não quer
  conversar. *Chamada minha.*
- **Pedido do jogador** (`ask`), calculado no início:
  - salário = salário base atual (pelo valor de hoje) × fator de situação:
    titular frequente (alta participação nos jogos da temporada, a partir de
    `comp.stats`) pede até +30%; reserva pouco usado, até −20%; boa forma
    (`c.form`) soma um pouco. Na renovação, o pedido nunca fica abaixo de 90%
    do salário atual, a menos que o jogador tenha 32 anos ou mais.
  - duração = preferência pela idade (jovem 4 a 5 anos, auge 3 a 4, 31+ 1 a 2).
- **Proposta do usuário**: salário e duração (1 a 5 anos). Resposta:
  - salário ≥ pedido e duração dentro da preferência ±1 → **aceita**.
  - salário ≥ 85% do pedido → **contraproposta**: meio-termo entre proposta e
    pedido, ajustando a duração para a preferência dele.
  - abaixo disso → **recusa** daquela proposta (conta como rodada).
  - Na 3ª rodada sem acordo, a negociação **encerra**.
- **Depois de uma negociação encerrada sem acordo**: o jogador fica sem
  conversar por 60 dias de jogo (`lockedUntil`). Se o contrato vencer antes
  disso, ele sai livre no fim da temporada. *Chamada minha: é a forma
  concreta de "cumpre o contrato e sai de graça" sem travar o jogador por
  anos.*
- **Contratar jogador de outro clube** (compra): a taxa continua 1,3× o valor
  e só é cobrada quando o salário é acertado. Mesma negociação, com
  `kind: "sign"`; o teto é verificado na hora de fechar.
- **Contratar jogador livre**: mesma negociação, sem taxa e em qualquer data
  (não depende da janela). *Chamada minha: jogador livre no futebol real pode
  assinar fora da janela.*
- **Venda** (`sell`, como hoje): o clube comprador assume o contrato atual do
  jogador.
- No multiplayer, a negociação fica no `ClubManagerState` do técnico: um
  técnico não vê as negociações do outro. Se dois técnicos negociarem com o
  mesmo jogador livre, quem fechar primeiro leva; a outra negociação é
  descartada com aviso.

### Vencimento dos contratos (no `endSeason`)

Para cada jogador com `until ≤ ano que termina`:

- **Do usuário (ou de técnico humano)**: se não renovou, vai para
  `freeAgents`, com notícia ("Fulano deixa o clube ao fim do contrato").
  Antes disso, quando faltar um mês para o fim da temporada, sai uma notícia
  de aviso listando os contratos que vão vencer.
- **De clube da IA**: a IA renova com probabilidade que depende da
  importância (overall em relação à média do elenco) e da idade; quem não é
  renovado vira livre. O novo contrato usa o salário base atual e a duração
  pela idade.
- Se um elenco ficar curto ou sem goleiro, a regra de reposição atual
  (`youthPlayer`, como nas aposentadorias) completa o mínimo.
- **Jogadores livres**: a IA contrata livres para cobrir posições carentes
  durante as janelas (mesmo mecanismo de `simulateAiMarket`). Livre que passar
  um ano inteiro sem clube se aposenta (sai de `freeAgents`). Limite de
  `freeAgents` para não pesar o save (ex.: no máximo 300; os piores saem
  primeiro). *Chamada minha.*

### IA e times só de IA

- Clubes de IA também respeitam o teto guardado em `wageCaps` ao contratar
  no mercado entre IAs e ao pegar livres. Quando o usuário vende um jogador
  para a IA, o teto do comprador não bloqueia a venda (o comprador é sorteado
  entre quem tem espaço; se ninguém tiver, entre todos, como hoje).
- Transferência IA→IA: o comprador dá um contrato novo (salário base atual,
  duração pela idade).

### Tela (web)

- **Elenco**: colunas "Salário" (mi/mês) e "Contrato até". Contratos que
  vencem nesta temporada ficam destacados. Botões "Renovar" (quando liberado)
  e "Rescindir".
- **Barra de folha** no topo do Elenco e do Mercado: `Folha 4,1 / 4,5 mi`,
  ficando vermelha acima do teto.
- **Mercado**: o salário atual aparece em cada jogador. Uma aba ou filtro
  "Livres" lista os `freeAgents`. "Contratar" abre o diálogo de negociação.
- **Diálogo de negociação** (renovar e contratar):

  ```
  Renovar · Gabriel Silva (MEI, 24a, OVR 78)
  Contrato atual: 0,18 mi/mês · até 2026
  Pede: 0,26 mi/mês · 4 anos

  Sua proposta: [ 0,22 ] mi/mês por [ 3 anos ]   Folha: 4,1 / 4,5 mi
  → "Aceito por 0,24 se forem 4 anos."  [Aceitar] [Nova proposta] [Desistir]
  ```

  Mostra a rodada (1/3), o efeito na folha antes de enviar e bloqueia o envio
  se passar do teto.
- **Notícias**: renovações, saídas de graça, contratações de livres e aviso
  de contratos vencendo.

### Ações novas na API

- `startNegotiation { playerId, kind, clubId? }` → devolve o pedido e a
  rodada (cria ou reabre a negociação).
- `offerContract { playerId, wage, years }` → `accepted | counter | refused |
  closed`, com a contraproposta quando houver.
- `acceptCounter { playerId }` → fecha pelo valor da contraproposta.
- `releasePlayer { playerId }` → rescisão.
- `buy` passa a exigir uma negociação aceita (ou é substituída pelo fluxo de
  negociação com `kind: "sign"`).

Todas validadas no servidor (teto, janela, mínimos de elenco, rodada,
bloqueio), como as ações atuais.

### Migração de carreiras existentes

Ao carregar uma carreira sem `contracts`: `ensureContracts` gera os contratos
de todos os jogadores de `c.squads`, cada técnico humano ganha `wageCap` =
folha atual × 1,10, e cada clube da IA ganha o seu em `wageCaps` pela mesma
regra. Nada mais muda: orçamento, elenco e histórico ficam
intactos.

## O que fica com quem construir

- A fórmula exata do salário base e as curvas de duração, desde que batam as
  metas de calibração acima e tenham teste.
- Os números exatos da IA (probabilidade de renovar, frequência de pegar
  livres), mantendo cerca de 20% de vencimentos por temporada e o mercado de
  livres vivo, mas não lotado.
- O layout fino das telas, seguindo o estilo atual (`globals.css`, cartões e
  tabelas já existentes no `CareerHome`).
- Dividir as entregas (motor e testes → API → telas), subindo a cada parte
  funcionando.

## Testes esperados (motor)

- Geração: todo jogador de `c.squads` recebe contrato; a distribuição de
  vencimentos fica perto de 20% ao ano; salários batem as metas.
- Teto: compra, contratação livre e renovação bloqueadas acima do teto;
  rescisão cobra 50% do restante.
- Negociação: aceita, contraproposta e recusa nas faixas definidas; o pedido
  não muda entre requisições; encerra na 3ª rodada; bloqueio de 60 dias.
- Vencimento: jogador do usuário não renovado vira livre; IA renova parte e
  libera parte; elencos nunca ficam abaixo do mínimo.
- Migração: carreira sem `contracts` ganha contratos e teto sem alterar mais
  nada.
