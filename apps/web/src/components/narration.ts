export type NarrationType =
  | "pass"
  | "cross"
  | "through"
  | "dribble"
  | "counter"
  | "tackle"
  | "interception"
  | "clearance"
  | "foul"
  | "offside"
  | "corner"
  | "shot"
  | "goal"
  | "save"
  | "miss"
  | "blocked"
  | "penalty"
  | "freeKick"
  | "yellow"
  | "red"
  | "injury"
  | "sub"
  | "kickoff"
  | "halftime"
  | "fulltime"
  | "bigChance"
  | "woodwork"
  | "shootoutGoal"
  | "shootoutMiss";

export interface NarrationContext {
  player?: string;
  other?: string;
  team?: string;
  xg?: number;
  minute?: number;
}

const PHRASES: Record<NarrationType, string[]> = {
  pass: ["", "", "{player} toca", "{player} passa para {other}", "{player} rola de lado", "Toque de {player}", "{player} encontra {other}", "Bola com {other}"],
  cross: ["{player} cruza na área!", "Lá vem o cruzamento de {player}!", "{player} levanta na área", "Cruzamento venenoso de {player}!", "{player} mete na cabeça de {other}", "{player} alça a bola na área"],
  through: ["{player} enfia a bola!", "Que passe de {player}! Lançamento para {other}", "{player} rasga a defesa com um passe", "Bola enfiada de {player} para {other}!", "{player} coloca {other} na cara do gol!", "Passe açucarado de {player}"],
  dribble: ["{player} parte para o drible!", "Olha o drible de {player}!", "{player} passa por {other}, que jogada!", "{player} deixa o marcador no chão!", "Que finta de {player}!", "{player} vai para cima da marcação"],
  counter: ["Contra-ataque! {player} dispara!", "Lá vai o {team} no contragolpe!", "{player} puxa o contra-ataque em velocidade!", "Saída rápida do {team}!", "Olha o contra-ataque perigoso com {player}!", "{player} arranca em velocidade!"],
  tackle: ["Desarme de {player}", "Que carrinho preciso de {player}!", "{player} chega firme e toma a bola", "{player} desarma {other}", "Roubada de bola de {player}", "{player} na marcação, bola recuperada"],
  interception: ["{player} intercepta", "{player} corta o passe", "Leitura perfeita de {player}!", "{player} se antecipa e fica com a bola", "Interceptação de {player}", "{player} lê a jogada e rouba"],
  clearance: ["{player} afasta", "{player} manda para longe!", "Chutão de {player} para aliviar", "{player} tira de cabeça", "{player} afasta o perigo", "Rebateu {player}!"],
  foul: ["Falta de {player}", "{player} derruba {other}, falta!", "O árbitro marca falta de {player}", "Entrada dura de {player}", "{player} comete a falta", "Apita o juiz: falta de {player}"],
  offside: ["Impedimento de {player}", "Bandeira levantada! {player} estava impedido", "{player} em posição irregular", "Impedido! {player} saiu antes da hora", "O assistente marca impedimento de {player}"],
  corner: ["Escanteio para o {team}", "Bola pela linha de fundo, escanteio para o {team}", "Vai ter escanteio para o {team}!", "Corner para o {team}", "{player} vai cobrar o escanteio"],
  shot: ["{player} bate!", "{player} solta a bomba!", "Chute de {player}!", "{player} arrisca de longe!", "{player} finaliza!", "Lá vai o chute de {player}!"],
  goal: ["GOOOOOOOOL! É de {player}!", "Que golaço de {player}!", "GOOOL do {team}! {player} balança a rede!", "É GOL! {player} não perdoa!", "GOOOOOL! Explode a torcida do {team}!", "Bola na rede! {player} marca para o {team}!", "Que pintura! GOOOL de {player}!", "Ééé do {team}! GOOOOL de {player}!"],
  save: ["Defende {player}!", "Que defesaça de {player}!", "{player} espalma!", "{player} voa e salva o time!", "Milagre de {player}!", "{player} segura firme"],
  miss: ["Para fora!", "{player} manda por cima!", "Passou raspando!", "Isola {player}!", "Ah, por pouco! Para fora", "{player} desperdiça"],
  blocked: ["Bloqueado!", "A zaga trava o chute de {player}!", "{other} se joga e bloqueia!", "Chute travado na defesa", "Bateu na marcação!"],
  penalty: ["PÊNALTI! Marca o árbitro!", "É pênalti para o {team}!", "Penalidade máxima! {player} vai para a cobrança", "O juiz aponta a marca da cal!", "Pênalti! Que chance para o {team}!"],
  freeKick: ["Falta perigosa para o {team}", "{player} ajeita a bola para a cobrança", "Cobrança de falta de {player}!", "{player} vai para a bola parada", "Tiro livre para o {team}"],
  yellow: ["Cartão amarelo para {player}", "Amarelo! {player} é advertido", "O árbitro mostra o amarelo para {player}", "{player} recebe o cartão amarelo", "Advertência para {player}"],
  red: ["CARTÃO VERMELHO! {player} expulso!", "Vermelho! {player} vai para o chuveiro mais cedo!", "Expulsão! {player} deixa o {team} com um a menos", "O árbitro não hesita: vermelho para {player}!", "{player} está fora do jogo!"],
  injury: ["{player} sente e pede atendimento", "{player} está caído no gramado", "Preocupação: {player} se machucou", "Entra a equipe médica para atender {player}", "{player} sente a lesão"],
  sub: ["Substituição no {team}: sai {other}, entra {player}", "Entra {player} no lugar de {other}", "Mudança no {team}: {player} entra", "{player} vai para o jogo, {other} deixa o campo", "Alteração no {team}: {player} por {other}"],
  kickoff: ["Rola a bola!", "Começa o jogo!", "Bola rolando, saída do {team}", "Autorizou o árbitro, está valendo!", "Vai começar! Saída com o {team}"],
  halftime: ["Fim do primeiro tempo", "Apita o árbitro: intervalo!", "Termina a primeira etapa", "Vamos para o intervalo", "Fim de papo no primeiro tempo"],
  fulltime: ["Fim de jogo!", "Acabou! Apita o árbitro!", "Termina a partida!", "É o fim do jogo!", "Encerrado o confronto!"],
  bigChance: ["Que chance!", "Grande oportunidade para {player}!", "{player} cara a cara com o goleiro!", "Olha o perigo! {player} sozinho!", "Chance claríssima para o {team}!", "Era a hora, {player}!"],
  woodwork: ["NA TRAVE!", "Carimbou o travessão!", "{player} acerta a trave!", "Uh! No poste!", "A trave salvou!", "Bola no pau! Que azar de {player}!"],
  shootoutGoal: ["{player} bate e converte!", "Gol! {player} não treme!", "{player} desloca o goleiro!", "Na rede! {player} marca", "Cobrança perfeita de {player}!"],
  shootoutMiss: ["{player} perde!", "Defendeu! {player} desperdiça!", "{player} isola a cobrança!", "Errou {player}!", "Pegou o goleiro! {player} não converte"],
};

const last: Partial<Record<NarrationType, number>> = {};

export function narrate(type: NarrationType, ctx: NarrationContext, rnd: () => number = Math.random): string {
  const list = PHRASES[type];
  if (!list || list.length === 0) return "";
  let idx = Math.floor(rnd() * list.length) % list.length;
  if (list.length > 1 && idx === last[type]) idx = (idx + 1) % list.length;
  last[type] = idx;
  return list[idx]
    .replace(/\{player\}/g, ctx.player ?? "o jogador")
    .replace(/\{other\}/g, ctx.other ?? "o companheiro")
    .replace(/\{team\}/g, ctx.team ?? "time");
}
