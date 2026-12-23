# Venda de jogadores — design

Data: 23/12/2026 · Projeto: Seja Técnico (modo carreira)

## Intenção

Hoje vender um jogador é um botão só: `sell()` resolve na hora, sorteia um
comprador de IA e paga sempre 0,9× o valor de mercado. Não há escolha nem
estratégia, e clubes de técnicos humanos nunca recebem nem fazem propostas —
o próprio código do mercado já avisa isso ("negociação entre humanos exige
proposta/aceite (ainda não implementado) — sem compra unilateral").

Esta entrega dá três caminhos de venda, cada um com um equilíbrio diferente
de velocidade, lucro e controle, e abre a negociação de jogadores entre dois
técnicos humanos na mesma carreira multiplayer:

1. **Leilão**: o que existe hoje, só que mais rápido de entender como opção
   "rápida e menos lucrativa" (resolve na hora, preço mais baixo).
2. **Lista de transferência**: mais lenta, mais lucrativa — o jogador fica
   anunciado e ofertas de clubes de IA vão chegando com o tempo; o usuário
   escolhe aceitar a melhor ou continuar esperando.
3. **Propostas espontâneas**: sem o usuário anunciar nada, clubes de IA (e,
   no multiplayer, outros técnicos humanos) podem procurar o usuário por um
   jogador que precisam. É a via mais lucrativa para ofertas da IA, mas o
   usuário não controla a frequência.
4. **Negociação entre técnicos humanos**: dois técnicos da mesma carreira
   multiplayer passam a negociar diretamente por dinheiro, por jogadores
   ou por uma combinação dos dois.

## Objetivos

- Leilão, lista e propostas espontâneas da IA usam o `playerValue` atual.
  Técnicos humanos negociam livremente. Nenhum dos fluxos depende do
  sistema de contratos.
- O usuário pode marcar um jogador como **"não vendável"**, removendo seu
  anúncio, encerrando propostas abertas e bloqueando novas abordagens.
- Propostas espontâneas podem chegar mesmo fora da janela de transferências,
  com frequência bem menor; leilão e lista continuam exigindo a janela
  aberta, como o mercado de hoje.
- A frequência das propostas espontâneas e das ofertas da lista reage à
  **carência de posição** dos clubes compradores (quem precisa de um lateral
  procura laterais), não só ao quanto o jogador vale.
- Negociação humano-humano com proposta, aceite, recusa e contraproposta (até
  3 rodadas), podendo incluir jogador(es) do proponente como parte do
  pagamento.
- Tudo validado no servidor (janela, mínimos de elenco, limite de elenco,
  orçamento, bloqueios), como as ações atuais de compra e venda.

## Fora do escopo

- Contratos (salário, ano de término): fica para o projeto já desenhado em
  `2026-12-22-contratos-design.md`. O preço de venda continua só
  `playerValue`.
- Empréstimo de jogadores, cláusula de rescisão, agente/intermediário.
- Leilão "de verdade" com lances indo e voltando por vários dias — ver
  decisão abaixo.
- Alterar as compras de jogadores de clubes de IA no mercado atual. A
  negociação entre humanos começa quando um técnico escolhe um jogador
  do elenco do outro, esteja ele listado ou não.

## Anti-objetivos (seria fracasso mesmo funcionando)

- Enxurrada de notificações: a lista e as propostas espontâneas precisam de
  teto e expiração, como `news`/`transfers` já têm hoje.
- Negociação humano-humano travada esperando para sempre: expira sozinha.
- Deixar "não vendável" sem efeito real — ele tem que bloquear a criação de
  qualquer proposta nova por aquele jogador, inclusive a de outro humano.
- Quebrar a economia atual: os preços continuam na mesma faixa de hoje (o
  leilão só fica um pouco abaixo do que o `sell()` paga agora).
- Pesar o save sem necessidade: `transferOffers` e o histórico de lista têm
  teto, como `news` (200) e `transfers` (100) já têm.

## Restrições do projeto

- Monorepo: motor em `packages/engine` (regras puras, testadas com vitest),
  API Hono em `apps/api` aplica as ações e salva `WorldCareer` como jsonb,
  site Next em `apps/web`.
- Ações passam por `apps/api/src/game/actions.ts` (tipos espelhados em
  `apps/web/src/lib/career-api.ts`, `CareerAction`), sempre dentro de
  `applyAction` → `withManager(c, clubId, …)`, que empresta os campos
  legados (`c.userClubId`, `c.budget` etc.) para o clube que está agindo.
  Quando uma ação mexe em **dois** clubes humanos ao mesmo tempo (a
  negociação humano-humano), ela não pode depender só do `withManager` do
  lado que chamou: tem que ler/gravar o `managerState(c, outroClubId)`
  diretamente. A operação deve respeitar a sincronização do orçamento
  do técnico ativo com `withManager`, para que o saldo não seja
  sobrescrito ao sair da ação.
- Só o dono da carreira avança o calendário (`advance`), e só depois que
  todos os técnicos humanos confirmarem "pronto" para o próximo jogo deles.
  O avanço do dia é compartilhado: `moveDate` já roda `simulateAiMarket` para
  o mundo inteiro de uma vez, não por técnico — a geração de novas ofertas
  (lista e espontâneas) entra no processamento compartilhado de datas,
  incluindo os caminhos de avanço que hoje atualizam `c.date` sem
  passar por `moveDate`. Uma mesma data não deve gerar ofertas duas vezes.
- Janela de transferências: 1º jan–31 mar e 1º jul–31 ago
  (`isTransferWindowOpen`). Leilão e lista continuam exigindo janela aberta,
  como hoje. Propostas espontâneas e negociações entre humanos podem
  avançar fora da janela, mas a transferência só é efetivada na abertura.
- Valor de mercado: `playerValue(p)` (overall e idade), em milhões. Preço de
  compra no mercado de IA é 1,3× o valor; a venda hoje paga 0,9×.
- `c.humanClubIds` lista quem é controlado por gente; `marketList` já exclui
  esses clubes do mercado de compra. A mesma exclusão vale para leilão e
  lista: o comprador de IA nunca é um clube humano.

## Decisões do usuário

- **Independente de contratos por enquanto**: toda a lógica usa
  `playerValue` como hoje. Quando os contratos existirem, podem refinar isto
  (ex.: clube não assedia jogador no último ano de contrato), mas isso é
  trabalho futuro, não desta entrega.
- **Leilão = resolução imediata**, com preço abaixo da lista e venda
  somente se houver um comprador de IA elegível, brasileiro ou estrangeiro.
- **Lista de transferência**: o jogador continua jogando normalmente e fica
  anunciado até o usuário vender, tirar da lista, ou a janela fechar
  (remoção automática, com aviso privado). Ofertas de clubes de IA vão chegando
  com o avanço dos dias; o usuário acumula e escolhe.
- **Propostas espontâneas**: a frequência é guiada pela **carência de
  posição** dos outros clubes (não pela "fama" do jogador). Chegam também
  **fora da janela**, só que bem mais raro. Pagam melhor que as ofertas da
  lista. O usuário pode marcar um jogador como **não vendável** para tirá-lo
  do mercado, preservando acordos já aceitos.
- **Negociação humano-humano**: fluxo de proposta formal com rodadas (até
  3), no estilo já desenhado para contratos — não é um aceita/recusa único.
- **Troca de jogadores**: a proposta aceita dinheiro, jogadores do
  comprador original ou os dois. Troca sem dinheiro é válida.
- **Acordo fora da janela**: técnicos podem propor, contrapropor e aceitar;
  o negócio aceito fica agendado para a próxima abertura. O valor em
  dinheiro fica reservado quando o comprador é humano.
- **Processo**: este documento é revisado antes de qualquer código. A
  entrega é dividida em motor + testes → API → tela, subindo a cada parte
  funcionando (igual ao combinado para contratos).

## O design

### Dados (novo estado em `WorldCareer`)

```ts
/** Jogador anunciado na lista de transferência pelo próprio clube (humano). */
export interface Listing {
  clubId: string;
  listedDate: string;
  windowEnd: string; // último dia da janela em que foi anunciado
  /** opcional: abaixo disso o usuário nem vê a oferta chegar (ela é descartada na geração) */
  minPrice?: number;
}

/**
 * Uma oferta por um jogador, de qualquer origem. Leilão não gera registro aqui —
 * resolve na hora, como o `sell()` de hoje.
 */
export interface TransferOffer {
  id: string;
  playerId: string;
  sellerClubId: string;
  /** comprador original; não muda quando o vendedor contrapropõe */
  buyerClubId: string;
  price: number;
  /** ids de jogadores do buyerClubId incluídos no pagamento; só existe em origin "human" */
  playersIn?: string[];
  origin: "listing" | "unsolicited" | "human";
  status: "pending" | "scheduled" | "completed" | "rejected" | "expired" | "withdrawn" | "cancelled";
  /** só usados em origin "human" */
  round?: 1 | 2 | 3;
  turnClubId?: string;
  date: string; // data da última atualização
  expiresDate: string; // prazo de resposta; só vale para propostas pendentes
  scheduledDate?: string; // abertura da próxima janela para acordos aceitos
}

declare module "./types" {
  interface WorldCareer {
    /** jogadores na lista de transferência, por id (só de clubes humanos) */
    listings?: Record<string, Listing>;
    /** jogadores indisponíveis para novas negociações */
    notForSale?: string[];
    /** ofertas em andamento ou recém-resolvidas, de todas as origens */
    transferOffers?: TransferOffer[];
  }
}
```

*(Na implementação real os campos entram direto em `WorldCareer` em
`world/types.ts`. Carreiras existentes interpretam a ausência desses campos
como lista, marcações e ofertas vazias.)*

### Leilão

- Venda imediata por **0,75×** o `playerValue`. Exige janela aberta e
  que o vendedor mantenha pelo menos 18 jogadores e 2 goleiros.
- Sorteia um comprador entre clubes de IA elegíveis, brasileiros ou
  estrangeiros, com vaga até o limite de 32 jogadores. Se não houver,
  informa que não apareceu comprador: o jogador fica e nenhum saldo ou
  histórico de transferência é alterado.
- Só a venda efetivada entra em `transfers` e nas notícias públicas.

### Lista de transferência

- `listPlayer(playerId, minPrice?)`: exige janela aberta e os mesmos mínimos
  de elenco do leilão (só entra na lista quem poderia ser vendido). Cria/
  atualiza `c.listings[playerId]`.
- `unlistPlayer(playerId)`: remove da lista a qualquer momento e encerra
  as ofertas pendentes originadas pela lista. Propostas diretas são
  independentes do anúncio.
- **Geração de ofertas** (dentro de `moveDate`, junto com
  `simulateAiMarket`): a cada dia que o calendário avança, para cada jogador
  listado, calcula quantos clubes de IA elegíveis, brasileiros ou
  estrangeiros, têm carência naquela posição — a mesma ideia que
  `simulateAiMarket` já usa para decidir o que um clube de IA compra.
  Quanto mais clubes carentes, maior a chance de uma nova oferta chegar
  naquele dia. Meta de calibração: com carência real, uma oferta nova a cada
  poucos dias de jogo; sem carência, raríssimo.
- Preço de cada oferta: `playerValue(p) × (0,95 a 1,10)`, sorteado.
  Abaixo de `minPrice` (se houver), a oferta nem é gerada.
- Mantém no máximo 3 ofertas pendentes da lista por jogador (a mais antiga
  cai se chegar uma nova depois do limite), para não lotar a tela.
- `respondOffer(offerId, "accept" | "reject")`: aceitar executa a
  transferência igual ao leilão (move jogador, paga, registra, remove o
  listing); recusar só descarta aquela oferta, sem fechar a lista nem
  bloquear novas ofertas.
- Ao passar pelo fechamento da janela do anúncio, remove a listagem e
  expira suas ofertas pendentes, com aviso privado ao técnico. Isso vale
  mesmo se o calendário saltar diretamente para outra janela aberta.

### Propostas espontâneas

- Mesma função de geração da lista, mas para jogadores **não listados** e
  **não marcados como não vendáveis** do(s) clube(s) humano(s). Roda para
  qualquer jogador do elenco, com chance bem menor que a da lista (o clube
  comprador está se metendo sem ser chamado).
- A IA procura jogadores que melhorem uma posição em que seu elenco tem
  carência. Quanto mais compradores elegíveis com esse perfil, maior a
  chance de oferta. Fora da janela de transferências, a chance cai para
  aproximadamente 1/5 do valor dentro da janela — continua existindo, só
  mais rara.
- Origem: `unsolicited`, de um clube de IA brasileiro ou estrangeiro.
  Preço: `playerValue(p) × (1,15 a 1,30)`, acima da lista.
- Expira sozinha depois de ~10 dias de jogo sem resposta (`expiresDate`),
  virando `expired` na caixa de ofertas.
- Resposta: só `accept`/`reject`, sem contraproposta (a IA não negocia
  propostas espontâneas, do jeito que ela também não negocia no mercado
  hoje). Aceitar fora da janela agenda o negócio (ver abaixo).
- `notForSale` (ver abaixo) impede que a geração crie qualquer oferta nova
  — de IA ou de humano — para aquele jogador.

### Marcar como não vendável

- `setNotForSale(playerId, value: boolean)`: alterna a tag no clube do
  usuário. Troca livre, sem custo, a qualquer momento.
- Ao marcar, tira o jogador da lista e encerra propostas pendentes que
  o incluam, como alvo ou parte de uma troca. Impede novas propostas de
  IA ou de humanos, bem como listagem, leilão e inclusão em troca até
  desmarcar. Acordos já aceitos continuam valendo.

### Negociação entre dois técnicos humanos

- `proposeTransfer({ playerId, toClubId, price, playersIn? })`: só permitido
  quando `toClubId` é um clube humano diferente de quem propõe
  (`c.humanClubIds`), o jogador é do `toClubId`, não está marcado
  `notForSale` nem comprometido com acordo agendado, e não há proposta
  pendente entre esses clubes pelo mesmo jogador. Cria uma proposta com
  `origin: "human"`, `round: 1`, `status: "pending"` e a vez do vendedor.
- `playersIn` contém jogadores do **comprador original**, mesmo quando o
  vendedor faz a contraproposta. Na criação e nas contrapropostas, o servidor
  valida o preço (finito e não negativo), a ausência de IDs duplicados, a
  titularidade dos jogadores e se estão disponíveis. Preço zero exige
  pelo menos um jogador em troca.
- `respondTransfer({ offerId, action: "accept" | "reject" | "counter", counterPrice?, counterPlayersIn? })`,
  chamado pelo clube indicado em `turnClubId`:
  - `accept`: valida e fecha o negócio nos termos atuais, imediata ou
    futuramente conforme a janela.
  - `reject`: fecha a oferta (`rejected`).
  - `counter`: substitui os termos atuais, incrementa a rodada e passa a
    vez. A sequência é: comprador propõe → vendedor contrapropõe →
    comprador contrapropõe → vendedor aceita ou recusa. A terceira
    proposta fica disponível até seu prazo de resposta, sem quarta rodada.
- `withdrawTransfer({ offerId })`: quem enviou os termos atuais pode
  retirá-los enquanto aguarda resposta.
- **Bloqueio pós-negociação sem acordo**: depois de uma oferta `rejected` ou
  `expired`, o mesmo comprador não pode propor de novo pelo mesmo jogador por
  ~15 dias de jogo. *Chamada minha, ajustável — evita spam sem travar a
  negociação por muito tempo.*
- Dois técnicos podem propor pelo mesmo jogador; o vendedor escolhe qual
  aceitar. Ao fechar ou agendar um negócio, encerra outras propostas
  pendentes que envolvam qualquer um dos jogadores negociados, inclusive
  os da troca. O servidor garante que aceites concorrentes não gerem uma
  transferência dupla.

### Aceite e transferência

- No aceite, o servidor revalida os termos, a titularidade e disponibilidade
  de todos os jogadores e o saldo disponível do comprador humano. Valida os
  elencos **depois** de aplicar todas as entradas e saídas da troca: cada
  clube humano fica com 18 a 32 jogadores, incluindo pelo menos 2 goleiros.
  O comprador de IA também precisa ter vaga até o limite de 32.
- Com a janela aberta, efetiva de uma vez as movimentações de jogadores,
  os saldos e o histórico. Se o negócio não for mais viável, encerra a
  proposta com o motivo, sem alterações de elenco ou saldo.
- Fora da janela, o aceite vira um acordo `scheduled` para a próxima
  abertura. Os jogadores ficam no elenco atual e seguem disponíveis para
  jogar, mas saem da lista e não podem entrar em outro negócio. Se o
  comprador for humano, o preço é reservado: compras e outros aceites
  usam o saldo descontadas as reservas. O vendedor só recebe ao efetivar.
- Na abertura, processa os acordos agendados antes de gerar novas ofertas,
  mesmo se um avanço pular a data de abertura. Revalida titularidade, elencos,
  verba reservada e participação dos técnicos. Se o negócio se tornou
  inviável (por exemplo, aposentadoria de um jogador ou elenco cheio),
  cancela com aviso privado, libera a reserva e desbloqueia os jogadores,
  sem transferir ninguém. A marcação «não vendável» feita depois do
  aceite não cancela o acordo.

### IA e times só de IA

- `simulateAiMarket` continua igual — transferências só entre clubes de IA,
  sem orçamento controlado e mantendo seu recorte atual. Nos novos fluxos
  de venda de clubes humanos, clubes de IA estrangeiros também são
  elegíveis. A geração de ofertas de lista/espontâneas
  reaproveita a lógica de carência de posição que já existe lá; extrair isso
  para uma função compartilhada é bem-vindo, mas não obrigatório para esta
  entrega.
- Clube de IA nunca aparece como alvo de `proposeTransfer` (isso é só entre
  humanos) nem recebe lista/proposta espontânea (ele não tem um "usuário"
  para decidir).

### Ações novas na API

```ts
| { type: "listPlayer"; playerId: string; minPrice?: number }
| { type: "unlistPlayer"; playerId: string }
| { type: "setNotForSale"; playerId: string; value: boolean }
| { type: "respondOffer"; offerId: string; action: "accept" | "reject" }
| { type: "proposeTransfer"; playerId: string; toClubId: string; price: number; playersIn?: string[] }
| { type: "respondTransfer"; offerId: string; action: "accept" | "reject" | "counter"; counterPrice?: number; counterPlayersIn?: string[] }
| { type: "withdrawTransfer"; offerId: string }
```

Todas validadas no servidor (janela quando for o caso, mínimos de elenco,
limite de 32, orçamento, `notForSale`, bloqueio de 15 dias), como `buy`/
`sell` já são hoje.

- A API usa o clube do membro autenticado; só os dois clubes envolvidos
  recebem os termos e avisos privados. Filtrar no servidor também nas
  respostas de estado e no polling; ocultar apenas na tela não basta.
- O feed público recebe apenas transferências concluídas. Reservas,
  contrapropostas e valores de acordos agendados ficam na caixa privada.
- Validar e gravar o negócio sobre a mesma versão da carreira, como uma
  alteração única. Em conflito, atualizar a caixa e mostrar o estado
  atual em vez de repetir o aceite automaticamente. Se a ação encerrar
  uma oferta inválida, precisa salvar esse desfecho antes de comunicar
  o motivo; lançar erro antes de salvar deixaria a oferta pendente.

### Tela (web)

- **Elenco**: cada jogador ganha um menu com "Leilão" (preço imediato, como
  o botão "vender" de hoje), "Listar" (abre a lista, pedindo `minPrice`
  opcional) e um toggle "Não vendável". Quem está listado mostra uma tag e
  as ofertas recebidas até agora.
- **Mercado**: nova seção/aba "Ofertas recebidas", juntando lista e
  propostas espontâneas pendentes, com aceitar/recusar e o preço de cada
  uma.
- **Outros elencos** (multiplayer): ao abrir o elenco de outro clube
  **humano**, um botão "Propor transferência" abre o diálogo de negociação
  (preço, jogadores do próprio elenco para incluir na troca).
- **Caixa de negociação humano-humano**: mostra as propostas enviadas e
  recebidas com outros técnicos, os termos atuais, a rodada (1 a 3) e de
  quem é a vez. Exibe Aceitar / Recusar / Contrapropor / Retirar conforme
  o lado e o estado.
- **Acordos agendados**: aparecem na caixa privada, com a data da próxima
  janela e a verba reservada. Fora da janela, o botão de aceite informa
  que a transferência será agendada.
- **Notícias**: só negócios concluídos entram no feed público. Propostas,
  respostas e cancelamentos aparecem nas caixas dos envolvidos.

## O que fica com quem construir

- Calibrar os fatores iniciais (0,75×, 0,95–1,10×, 1,15–1,30×) e as
  probabilidades, mantendo a ordem de preços e as metas de frequência.
- Extrair (ou não) a lógica de carência de posição do `simulateAiMarket`
  para uma função compartilhada.
- O layout fino das telas, seguindo o estilo atual (`CareerHome.tsx`,
  cartões e tabelas já existentes).
- Dividir as entregas (motor e testes → API → telas), subindo a cada parte
  funcionando.

## Testes esperados

- **Leilão**: preço, janela e mínimos; comprador estrangeiro pode ser
  elegível; sem comprador com vaga, elenco, saldo e histórico não mudam.
- **Lista**: `listPlayer`/`unlistPlayer` respeitam janela e mínimos; ofertas
  simuladas ao longo de vários avanços de dia aparecem com mais frequência
  quando há carência de posição real entre os compradores elegíveis;
  respeitam `minPrice`; limite de 3 ofertas pendentes por jogador; fechamento
  da janela remove listagens e expira suas ofertas, inclusive ao avançar
  de 30 de março para 8 de julho.
- **Propostas espontâneas**: aparecem dentro e fora da janela, com a
  frequência fora da janela nitidamente menor; exigem carência e melhora
  na posição; pagam mais que as ofertas da lista e expiram sem resposta.
- **Não vendável**: tira da lista, encerra ofertas pendentes e bloqueia
  novas abordagens; preserva acordos já aceitos.
- **Negociação humano-humano**: fluxo completo aceitar / recusar /
  contrapropor até a 3ª rodada; troca sem dinheiro; validação dos dois
  elencos finais e do orçamento; bloqueio de 15 dias após falha.
- **Acordos agendados**: aceitar fora da janela mantém os jogadores nos
  elencos e reserva a verba do comprador humano. Na abertura, efetiva
  mesmo após salto de datas ou cancela e libera a reserva se o negócio
  não puder mais ser concluído.
- **API multiplayer**: um terceiro técnico não vê os termos nem pode
  responder. Dois aceites simultâneos que disputam o mesmo jogador só
  podem concluir um negócio, sem crédito ou débito em duplicidade.
