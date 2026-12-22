# Seja Técnico

Simulador de carreira de técnico no futebol brasileiro: Série A, Copa do Brasil, estaduais, Libertadores, Sul-Americana, Supercopa, Recopa e Intercontinental, com elencos reais.

## Estrutura (monorepo com npm workspaces)

```
packages/
  engine/   @seja/engine  motor: partida (lance a lance e estatística), competições, calendário, carreira, evolução
  data/     @seja/data    dados reais: raw/ (pesquisa + base da EA), scripts/ (build-world, crests) e dist/world.json
apps/
  web/      @seja/web     site em Next.js (interface)
```

O motor é TypeScript puro, sem React. O site importa `@seja/engine` e `@seja/data`; um back-end futuro (`apps/api`) pode reaproveitar o mesmo motor.

```bash
npm install
npm run dev          # site em http://localhost:3000
npm test             # testes de todos os pacotes
npm run typecheck    # tipos de todos os pacotes
npm run lint
npm run build        # build de produção do site
npm run build-world  # regenera packages/data/dist/world.json a partir de packages/data/raw
npm run crests       # baixa os escudos para apps/web/public/crests
npm run calibrate    # 600 jogos por modo com médias (realismo do motor)
npm run real-teams -w @seja/engine   # regenera os elencos históricos dos testes
```

## Modos de simulação

- **Lance a lance** (`engine/detailed.ts`): minuto a minuto, com disputa de posse pelo meio-campo, sequências de passe com chance de erro (pressão, ritmo e estilo), entrada no último terço (ataque contra defesa), tipos de chance (cruzamento, enfiada, drible, chute de fora, contra-ataque, falta, pênalti, escanteio), xG por finalização, bloqueios, defesas, cartões, lesões, fadiga, substituições automáticas e mudança de postura conforme o placar.
- **Estatístico** (`engine/statistical.ts`): gols por Poisson a partir da força dos setores e das táticas. Rápido, bom para temporadas inteiras.

## Overall, escalação e táticas

- O overall de cada jogador é calculado por posição (`engine/ratings.ts`). Jogador improvisado recebe penalidade (posição parecida −7%, mesma linha −15%, outra linha −30%).
- A força do time é calculada por setor (goleiro, defesa, meio e ataque) a partir dos 11 em campo, considerando o cansaço. Uma expulsão enfraquece o setor afetado.
- Táticas: formação, mentalidade, pressão, ritmo, amplitude, estilo de passe e linha defensiva. Cada uma tem efeito e custo: pressão alta ganha posse, mas cansa e faz mais faltas; linha alta compacta o meio, mas abre espaço para enfiadas e contra-ataques de atacantes rápidos; e assim por diante.

## Formato dos times (JSON importado na aba Times)

```jsonc
{
  "id": "meu-time",
  "name": "Meu Time FC",
  "shortName": "MTF",
  "colors": { "primary": "#b91c1c", "secondary": "#ffffff" },
  "tactics": {
    "formation": "4-3-3",          // 4-4-2, 4-3-3, 4-2-3-1, 4-1-2-1-2, 3-5-2, 3-4-3, 5-3-2, 5-4-1
    "mentality": 0,                // -2 a 2
    "pressing": 3,                 // 1 a 5
    "tempo": 3,                    // 1 a 5
    "width": "normal",             // narrow | normal | wide
    "passingStyle": "mixed",       // short | mixed | direct
    "defensiveLine": "medium"      // low | medium | high
  },
  "lineup": ["id-do-goleiro", "..."],   // 11 ids na ordem das posições da formação
  "players": [
    {
      "id": "p1", "name": "Fulano", "number": 1, "position": "GK", "age": 27,
      "attributes": { "pace": 45, "shooting": 20, "passing": 55, "dribbling": 30,
                      "defending": 25, "physical": 65, "goalkeeping": 80, "stamina": 70 }
    }
  ]
}
```

Posições: `GK, CB, LB, RB, CDM, CM, CAM, LM, RM, LW, RW, ST`. Para adicionar um time, importe o arquivo na aba **Times**. Se a escalação for inválida, o sistema escala automaticamente.

## Recursos

- **Partida ao vivo** (lance a lance): campo 2D animado com troca de lado no intervalo, câmera que segue a bola, visão 3D, narração, sons (Web Audio), linha do tempo clicável para rever lances, linha de impedimento, clima. Escolha "Você comanda" para fazer substituições e mudar a tática durante o jogo.
- **Mecânicas**: cansaço, substituições automáticas, embalo (momentum), entrosamento, estilos de jogo (tiki-taka, contra-ataque, bola longa, gegenpress), linha de impedimento, marcação por zona ou individual, cobradores de bola parada, atributos opcionais (cabeceio, chute de fora, visão, agressividade, liderança, pé fraco), árbitro com rigor, clima e gramado, prorrogação e pênaltis.
- **Campeonato** rodada a rodada, com cansaço acumulado, lesões, suspensões (3 amarelos ou vermelho) e rodízio automático.
- **Copa** mata-mata com chaveamento, prorrogação e pênaltis.
- **Carreira**: temporadas, mercado de transferências, orçamento, evolução por idade e aposentadorias.
- **Times**: editor na tela, importação e exportação em JSON.
- **Laboratório de táticas**: compara formações e estilos em centenas de jogos.
- Tudo é salvo automaticamente no navegador.

```bash
npm test   # testes do motor, competições e animação
```
