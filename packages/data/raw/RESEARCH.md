# Instruções para a pesquisa de elencos

Grave um arquivo por clube em `data-src/clubs/<id>.json`, seguindo EXATAMENTE o formato de `data-src/README.md`. Dados reais e ATUAIS (dezembro de 2026).

Como pesquisar (ferramentas de busca e fetch da web):
- Elenco atual e números de camisa: Transfermarkt (página "plantel"/"elenco" do clube), ogol.com.br ou site oficial.
- Técnico atual: Transfermarkt / ge.globo / imprensa local (confirme que ainda está no cargo em dez/2026).
- Ratings: EA SPORTS FC 26 (sofifa.com, futbin.com, fifaindex.com, fifacm.com). Use o overall e as 6 notas de face (PAC/SHO/PAS/DRI/DEF/PHY). Se o jogador não existir no FC 26, estime de forma coerente com o elenco (idade, valor de mercado, minutos) e marque `"estimated": true`.
- Escalação titular: a mais usada nos últimos jogos (ge.globo, sofascore, fbref, besoccer). Escolha a formação permitida mais próxima.
- Cores oficiais em hex; táticas coerentes com o estilo do técnico.
- Coloque em `sources` as URLs usadas.

Seja eficiente: se um site bloquear, use outro. NÃO edite nenhum outro arquivo do projeto (há outros agentes gravando outros clubes em paralelo). Não crie commits. Não sobrescreva arquivo de clube que já exista em `data-src/clubs/` (outro agente pode ter feito).

Validação de cada arquivo:
```
node -e "const c=require('./data-src/clubs/<id>.json'); if(c.lineup.length!==11||!c.lineup.every(n=>c.players.some(p=>p.name===n))) throw 'lineup inválido'; console.log(c.id, c.players.length)"
```

Devolva um resumo CURTO: por clube, técnico, formação, nº de jogadores, 3 maiores overalls e quantos foram estimados.
