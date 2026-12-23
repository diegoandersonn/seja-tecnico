# Contexto do projeto — Seja Técnico

## Objetivo

Simulador de carreira de técnico de futebol brasileiro, com temporadas, competições nacionais e continentais, mercado, evolução de elenco, partidas rápidas e animação lance a lance.

## Repositório e ambiente

- Repositório: `diegoandersonn/seja-tecnico`
- Branch principal: `main`
- Diretório local: `/home/diegoanderson/git/football-sim`
- Desenvolvimento local: PGlite. Não trocar para o banco de produção sem pedido explícito.
- Produção: Vercel (web), Render (API) e Neon (banco). O Render pode precisar de Manual Deploy depois de um push.
- O web fala com a API pela rota `/api/...`; em produção o rewrite usa `API_URL` em `apps/web/next.config.ts`. Localmente, sem `API_URL`, usa `http://localhost:4000`.

### Comandos locais

```bash
npm run dev:api  # API: http://localhost:4000
npm run dev      # Web: http://localhost:3000
```

## Arquitetura

Monorepo npm workspaces:

```text
apps/
  api/          Hono + Drizzle
  web/          Next.js
packages/
  engine/       motor TypeScript de partidas, carreira e competições
  data/         dados de clubes, elencos e escudos
```

Arquivos centrais:

- `packages/engine/src/world/career.ts`: avanço da carreira, mercado e transferências.
- `packages/engine/src/world/types.ts`: estado persistido de carreira.
- `packages/engine/src/detailed.ts`: motor lance a lance.
- `packages/engine/src/statistical.ts`: simulação rápida/estatística.
- `apps/api/src/game/actions.ts`: ações da carreira.
- `apps/api/src/game/live.ts`: partida multiplayer persistida e autoritativa no servidor.
- `apps/api/src/game/summary.ts`: dados resumidos da lista de carreiras.
- `apps/web/src/components/career/CareerHome.tsx`: tela principal e mercado da carreira.
- `apps/web/src/components/career/MultiplayerLiveMatch.tsx`: partida multiplayer ao vivo.
- `apps/web/src/components/PitchView.tsx`: campo 2D e controles de animação.
- `apps/web/src/components/pitchSim.ts`: converte jogadas em animação visual.

## Regras e decisões importantes

### Next.js e arquivos gerados

- Há `AGENTS.md` na raiz e em `apps/web/`, gerados/manipulados pelo Next. Não remover os blocos `BEGIN:nextjs-agent-*`: o `next dev` os recria.
- Antes de mudar APIs ou convenções específicas do Next instalado, consulte a documentação local em `apps/web/node_modules/next/dist/docs/`.

### Partidas

- **Simulação rápida**: usa `statistical.ts`; é o padrão dos botões rápidos e da simulação de jogos que o usuário não acompanha.
- **Simular apenas**: usa a animação lance a lance (`DetailedMatch` + `PitchView`).
- O modo estatístico deve fazer substituições por lesão e cansaço, incluindo os jogadores que entram no relatório.
- A animação pausa automaticamente no intervalo, prorrogação e disputa de pênaltis; o usuário precisa clicar em continuar.

### Multiplayer

- O servidor é a autoridade da partida entre humanos. Não rodar motores independentes como fonte de verdade no navegador.
- A tela web recebe e acumula as jogadas do servidor num buffer estável, entregue ao `PitchView`.
- O `PitchView` suporta `liveFinished` e `resumeFrom(idx)` para não declarar fim de jogo quando o buffer temporariamente acaba.
- Partidas contra IA na carreira solo podem rodar o `DetailedMatch` no navegador, persistindo o resultado no final.

### Mercado

- A janela abre entre **1º de janeiro e 31 de março** e entre **1º de julho e 31 de agosto**.
- Clubes humanos não podem comprar jogadores de outros humanos unilateralmente.
- Durante a janela, clubes controlados por IA podem negociar entre si. As transferências são registradas em `career.transfers` para o feed de recentes/mais caras.
- O mercado da IA não controla orçamento persistente dos clubes; o preço é calculado para exibição.

### Dados de clubes e competições

- Fontes editáveis ficam em `packages/data/raw/data-src/`; o conteúdo gerado vai para `packages/data/src/data/world/`.
- Ao mudar dados brutos, execute `npm run build-world`.
- Use IDs como slug ASCII minúsculo; escalações têm 11 nomes existentes no elenco, na ordem dos slots da formação.
- Ao adicionar/alterar escudos, use `npm run crests`.
- Dados de pesquisa devem registrar fontes e marcar estimativas com `estimated: true`.

## Interface

- A Home deve mostrar os próximos três jogos com data, casa/fora e competição.
- Indicador de janela de transferências aparece na Home, Calendário e Mercado.
- Transferências recentes e mais caras aparecem na Home e no Mercado.
- A fase de grupos precisa manter cada tabela dentro do próprio card, com rolagem horizontal quando necessário.
- Não criar arquivos `*.spec.ts` novos no frontend.

## Validação

```bash
npm run typecheck --workspaces
npm test --workspaces
```

Para mudanças nos dados:

```bash
npm run build-world
```

## Situação atual

Commits relevantes já enviados:

- `506555c` — animação ao vivo em carreira solo e multiplayer.
- `d59d25e` — substituições na simulação rápida.
- `cb81325` — layout de grupos e nomes de botões.

Alterações em andamento ainda podem estar sem commit. Confira sempre:

```bash
git status --short
git log --oneline -10
```
