// Gera os elencos históricos (usados nos testes e na calibragem) em tests/fixtures/teams. Uso: npm run real-teams -w @seja/engine
// Cada jogador tem um overall-alvo (referência: FIFA da época + desempenho real) e um perfil de atributos;
// os atributos que compõem o overall da posição são escalados para bater o alvo.
import { writeFileSync } from "node:fs";
import { overallAt } from "../src/ratings";
import type { Attributes, Player, Position, Tactics, TeamData } from "../src/types";

// [nome, número, posição, idade, overall, vel, fin, pas, dri, def, fis, resistência]
type Row = [string, number, Position, number, number, number, number, number, number, number, number, number];

interface Def {
  id: string;
  name: string;
  shortName: string;
  colors: { primary: string; secondary: string };
  tactics: Tactics;
  starters: Row[];
  bench: Row[];
}

const TEAMS: Def[] = [
  {
    id: "real-madrid-2017",
    name: "Real Madrid 2016/17",
    shortName: "RMA",
    colors: { primary: "#f5f5f4", secondary: "#b08d2b" },
    // final da Champions em Cardiff: losango com Isco atrás de Benzema e Cristiano
    tactics: { formation: "4-1-2-1-2", mentality: 1, pressing: 3, tempo: 4, width: "wide", passingStyle: "short", defensiveLine: "high" },
    starters: [
      ["Keylor Navas", 1, "GK", 30, 85, 0, 0, 0, 0, 0, 0, 70],
      ["Dani Carvajal", 2, "RB", 25, 84, 85, 55, 77, 80, 80, 77, 90],
      ["Raphaël Varane", 5, "CB", 24, 85, 84, 40, 62, 66, 86, 82, 78],
      ["Sergio Ramos", 4, "CB", 31, 89, 77, 61, 72, 70, 90, 84, 84],
      ["Marcelo", 12, "LB", 29, 87, 82, 71, 83, 88, 77, 76, 87],
      ["Casemiro", 14, "CDM", 25, 84, 64, 64, 74, 69, 85, 87, 90],
      ["Luka Modrić", 19, "CM", 31, 89, 74, 74, 89, 90, 72, 67, 92],
      ["Toni Kroos", 8, "CM", 27, 89, 55, 81, 92, 81, 70, 71, 86],
      ["Isco", 22, "CAM", 25, 86, 76, 77, 85, 91, 45, 62, 78],
      ["Karim Benzema", 9, "ST", 29, 86, 77, 85, 78, 86, 39, 78, 76],
      ["Cristiano Ronaldo", 7, "ST", 32, 94, 89, 95, 82, 90, 33, 80, 88],
    ],
    bench: [
      ["Kiko Casilla", 13, "GK", 30, 78, 0, 0, 0, 0, 0, 0, 65],
      ["Pepe", 3, "CB", 34, 84, 72, 50, 62, 62, 86, 84, 75],
      ["Nacho", 6, "CB", 27, 79, 72, 45, 62, 63, 80, 76, 80],
      ["Danilo", 23, "RB", 25, 79, 79, 58, 72, 75, 76, 76, 82],
      ["Fábio Coentrão", 15, "LB", 29, 79, 80, 60, 77, 78, 76, 70, 76],
      ["Mateo Kovačić", 16, "CM", 23, 81, 77, 67, 81, 86, 63, 72, 84],
      ["James Rodríguez", 10, "CAM", 25, 86, 72, 85, 86, 85, 44, 67, 75],
      ["Marco Asensio", 20, "LW", 21, 80, 84, 79, 76, 82, 40, 63, 80],
      ["Lucas Vázquez", 17, "RW", 25, 80, 84, 70, 78, 80, 55, 67, 88],
      ["Gareth Bale", 11, "RW", 27, 89, 94, 86, 82, 85, 56, 80, 76],
      ["Álvaro Morata", 21, "ST", 24, 82, 77, 82, 68, 78, 38, 78, 78],
      ["Mariano Díaz", 18, "ST", 23, 73, 77, 72, 58, 70, 35, 75, 75],
    ],
  },
  {
    id: "sao-paulo-2005",
    name: "São Paulo 2005",
    shortName: "SAO",
    colors: { primary: "#dc2626", secondary: "#f8fafc" },
    // campeão da Libertadores e do Mundial de Clubes com Paulo Autuori, no 3-5-2
    tactics: { formation: "3-5-2", mentality: 0, pressing: 3, tempo: 3, width: "wide", passingStyle: "mixed", defensiveLine: "medium" },
    starters: [
      ["Rogério Ceni", 1, "GK", 32, 84, 0, 0, 0, 0, 0, 0, 75],
      ["Fabão", 3, "CB", 29, 76, 55, 45, 55, 50, 78, 84, 74],
      ["Diego Lugano", 5, "CB", 24, 81, 68, 50, 58, 55, 83, 86, 82],
      ["Edcarlos", 4, "CB", 20, 73, 72, 35, 55, 55, 74, 76, 78],
      ["Cicinho", 2, "RM", 25, 80, 86, 68, 79, 80, 68, 70, 88],
      ["Mineiro", 8, "CM", 30, 78, 70, 62, 76, 72, 76, 74, 90],
      ["Josué", 7, "CDM", 25, 78, 70, 58, 76, 70, 79, 76, 90],
      ["Danilo", 10, "CM", 26, 79, 68, 72, 82, 79, 55, 70, 78],
      ["Júnior", 6, "LM", 31, 77, 78, 62, 78, 76, 70, 70, 80],
      ["Amoroso", 11, "ST", 31, 82, 82, 82, 72, 84, 30, 70, 74],
      ["Aloísio", 9, "ST", 30, 76, 70, 76, 62, 70, 35, 82, 80],
    ],
    bench: [
      ["Bosco", 12, "GK", 30, 71, 0, 0, 0, 0, 0, 0, 65],
      ["Alex", 13, "CB", 23, 70, 65, 40, 52, 50, 72, 76, 75],
      ["Flávio Donizete", 14, "CB", 22, 68, 66, 40, 52, 50, 70, 74, 74],
      ["Souza", 15, "CDM", 30, 73, 65, 55, 70, 64, 74, 75, 82],
      ["Richarlyson", 16, "LM", 23, 73, 78, 60, 70, 72, 68, 72, 84],
      ["Renan", 17, "CM", 22, 69, 70, 60, 70, 70, 60, 65, 78],
      ["Grafite", 18, "ST", 26, 77, 82, 78, 60, 75, 35, 78, 78],
      ["Luizão", 19, "ST", 29, 77, 70, 80, 60, 70, 33, 80, 72],
      ["Diego Tardelli", 20, "ST", 20, 71, 80, 70, 62, 74, 30, 66, 76],
    ],
  },
  {
    id: "tottenham-2019",
    name: "Tottenham 2018/19",
    shortName: "TOT",
    colors: { primary: "#132257", secondary: "#f8fafc" },
    // finalista da Champions com Pochettino: 4-2-3-1 com pressão alta
    tactics: { formation: "4-2-3-1", mentality: 1, pressing: 4, tempo: 4, width: "normal", passingStyle: "mixed", defensiveLine: "high" },
    starters: [
      ["Hugo Lloris", 1, "GK", 32, 88, 0, 0, 0, 0, 0, 0, 70],
      ["Kieran Trippier", 2, "RB", 28, 82, 75, 62, 83, 75, 78, 71, 86],
      ["Toby Alderweireld", 4, "CB", 30, 87, 64, 55, 73, 62, 88, 80, 78],
      ["Jan Vertonghen", 5, "CB", 32, 86, 67, 57, 76, 68, 86, 80, 76],
      ["Danny Rose", 3, "LB", 28, 80, 87, 62, 74, 78, 76, 76, 82],
      ["Moussa Sissoko", 17, "CDM", 29, 80, 80, 66, 74, 78, 74, 84, 90],
      ["Harry Winks", 8, "CDM", 23, 78, 67, 58, 80, 77, 72, 64, 84],
      ["Christian Eriksen", 23, "RM", 27, 88, 73, 82, 89, 85, 52, 64, 90],
      ["Dele Alli", 20, "CAM", 23, 85, 76, 80, 79, 83, 62, 77, 87],
      ["Son Heung-min", 7, "LM", 26, 86, 88, 84, 78, 86, 42, 68, 86],
      ["Harry Kane", 10, "ST", 25, 89, 70, 91, 79, 81, 47, 83, 84],
    ],
    bench: [
      ["Paulo Gazzaniga", 13, "GK", 27, 77, 0, 0, 0, 0, 0, 0, 65],
      ["Davinson Sánchez", 6, "CB", 22, 81, 80, 40, 58, 60, 82, 85, 80],
      ["Juan Foyth", 25, "CB", 21, 75, 72, 40, 64, 66, 76, 72, 76],
      ["Kyle Walker-Peters", 37, "RB", 22, 71, 82, 45, 66, 72, 68, 62, 78],
      ["Ben Davies", 33, "LB", 26, 79, 74, 55, 74, 72, 78, 74, 80],
      ["Eric Dier", 15, "CDM", 25, 81, 64, 64, 75, 68, 81, 82, 80],
      ["Victor Wanyama", 12, "CDM", 27, 79, 62, 62, 68, 64, 80, 86, 78],
      ["Erik Lamela", 11, "RW", 27, 80, 78, 77, 78, 84, 55, 65, 80],
      ["Lucas Moura", 27, "RW", 26, 82, 91, 76, 74, 86, 40, 66, 82],
      ["Fernando Llorente", 18, "ST", 34, 79, 50, 80, 64, 70, 40, 87, 70],
    ],
  },
  {
    id: "santos-2011",
    name: "Santos 2011",
    shortName: "SAN",
    colors: { primary: "#111827", secondary: "#f8fafc" },
    // campeão da Libertadores com Muricy: 4-3-1-2 com Ganso de meia e Neymar solto no ataque
    tactics: { formation: "4-1-2-1-2", mentality: 1, pressing: 3, tempo: 4, width: "narrow", passingStyle: "short", defensiveLine: "medium" },
    starters: [
      ["Rafael Cabral", 1, "GK", 21, 77, 0, 0, 0, 0, 0, 0, 70],
      ["Danilo", 2, "RB", 20, 75, 80, 58, 70, 72, 73, 72, 85],
      ["Edu Dracena", 3, "CB", 30, 78, 62, 50, 60, 55, 80, 80, 76],
      ["Durval", 4, "CB", 31, 75, 60, 45, 55, 50, 77, 80, 74],
      ["Léo", 6, "LB", 35, 75, 74, 58, 72, 72, 72, 68, 74],
      ["Adriano", 5, "CDM", 24, 73, 68, 50, 66, 62, 75, 76, 86],
      ["Arouca", 8, "CM", 24, 78, 74, 58, 76, 74, 76, 74, 88],
      ["Elano", 7, "CM", 30, 79, 70, 80, 82, 77, 55, 68, 78],
      ["Paulo Henrique Ganso", 10, "CAM", 21, 82, 62, 75, 88, 82, 40, 66, 70],
      ["Neymar", 11, "ST", 19, 84, 92, 81, 77, 92, 30, 55, 80],
      ["Zé Love", 9, "ST", 23, 72, 74, 72, 58, 68, 35, 78, 78],
    ],
    bench: [
      ["Aranha", 12, "GK", 30, 72, 0, 0, 0, 0, 0, 0, 65],
      ["Bruno Rodrigo", 13, "CB", 26, 72, 60, 42, 55, 50, 74, 76, 74],
      ["Pará", 14, "RB", 25, 71, 78, 50, 66, 70, 68, 68, 82],
      ["Alex Sandro", 15, "LB", 20, 73, 80, 55, 70, 74, 70, 72, 80],
      ["Henrique", 16, "CDM", 25, 73, 62, 50, 64, 58, 75, 74, 80],
      ["Ibson", 17, "CM", 28, 75, 68, 70, 74, 76, 60, 68, 80],
      ["Alan Patrick", 18, "CAM", 20, 72, 70, 70, 74, 76, 40, 58, 74],
      ["Borges", 19, "ST", 30, 77, 62, 80, 64, 70, 35, 78, 72],
      ["Alan Kardec", 20, "ST", 22, 70, 66, 70, 56, 64, 33, 78, 74],
    ],
  },
  {
    id: "barcelona-2011",
    name: "Barcelona 2010/11",
    shortName: "BAR",
    colors: { primary: "#a50044", secondary: "#004d98" },
    // campeão da Champions em Wembley com Guardiola: 4-3-3 com Messi de falso 9
    tactics: { formation: "4-3-3", mentality: 1, pressing: 5, tempo: 3, width: "wide", passingStyle: "short", defensiveLine: "high" },
    starters: [
      ["Víctor Valdés", 1, "GK", 29, 85, 0, 0, 0, 0, 0, 0, 70],
      ["Daniel Alves", 2, "RB", 28, 86, 86, 68, 82, 85, 76, 74, 92],
      ["Gerard Piqué", 3, "CB", 24, 86, 70, 55, 72, 66, 87, 82, 80],
      ["Javier Mascherano", 14, "CB", 27, 84, 72, 50, 72, 70, 85, 80, 90],
      ["Éric Abidal", 22, "LB", 31, 82, 80, 45, 70, 70, 82, 80, 82],
      ["Xavi", 6, "CM", 31, 92, 66, 74, 95, 89, 66, 64, 90],
      ["Sergio Busquets", 16, "CDM", 22, 85, 60, 55, 84, 78, 84, 76, 88],
      ["Andrés Iniesta", 8, "CM", 27, 91, 76, 76, 91, 93, 58, 62, 84],
      ["Pedro", 17, "RW", 23, 83, 86, 80, 76, 84, 45, 62, 88],
      ["Lionel Messi", 10, "ST", 23, 94, 91, 92, 88, 97, 32, 62, 82],
      ["David Villa", 7, "LW", 29, 87, 82, 89, 76, 85, 34, 68, 82],
    ],
    bench: [
      ["José Manuel Pinto", 13, "GK", 35, 74, 0, 0, 0, 0, 0, 0, 65],
      ["Carles Puyol", 5, "CB", 33, 86, 72, 50, 66, 62, 88, 84, 84],
      ["Gabriel Milito", 18, "CB", 30, 78, 60, 45, 66, 58, 80, 78, 74],
      ["Maxwell", 19, "LB", 29, 78, 76, 50, 74, 76, 74, 70, 80],
      ["Adriano", 21, "LB", 26, 77, 80, 62, 72, 76, 70, 70, 80],
      ["Seydou Keita", 15, "CM", 31, 80, 68, 70, 76, 72, 76, 78, 86],
      ["Thiago Alcântara", 30, "CM", 20, 76, 72, 66, 80, 82, 55, 58, 78],
      ["Ibrahim Afellay", 20, "RW", 25, 78, 80, 74, 76, 80, 40, 64, 80],
      ["Bojan", 9, "ST", 20, 77, 80, 77, 70, 80, 30, 58, 76],
    ],
  },
  {
    id: "milan-2005",
    name: "Milan 2004/05",
    shortName: "MIL",
    colors: { primary: "#fb090b", secondary: "#000000" },
    // finalista da Champions em Istambul com Ancelotti: losango com Kaká atrás de Shevchenko e Crespo
    tactics: { formation: "4-1-2-1-2", mentality: 0, pressing: 3, tempo: 3, width: "narrow", passingStyle: "short", defensiveLine: "medium" },
    starters: [
      ["Dida", 1, "GK", 31, 88, 0, 0, 0, 0, 0, 0, 70],
      ["Cafu", 2, "RB", 34, 85, 82, 60, 78, 80, 80, 78, 90],
      ["Jaap Stam", 31, "CB", 32, 86, 68, 45, 62, 58, 88, 88, 80],
      ["Alessandro Nesta", 13, "CB", 29, 91, 78, 45, 70, 68, 93, 82, 84],
      ["Paolo Maldini", 3, "LB", 36, 88, 72, 50, 74, 70, 90, 80, 80],
      ["Andrea Pirlo", 21, "CDM", 25, 88, 62, 76, 94, 86, 70, 62, 84],
      ["Gennaro Gattuso", 8, "CM", 27, 84, 70, 58, 72, 68, 86, 84, 95],
      ["Clarence Seedorf", 20, "CM", 29, 86, 72, 80, 84, 84, 68, 80, 86],
      ["Kaká", 22, "CAM", 23, 89, 88, 84, 84, 90, 40, 74, 84],
      ["Andriy Shevchenko", 7, "ST", 28, 92, 88, 93, 76, 86, 38, 80, 82],
      ["Hernán Crespo", 11, "ST", 29, 86, 76, 89, 68, 78, 35, 80, 76],
    ],
    bench: [
      ["Christian Abbiati", 12, "GK", 27, 78, 0, 0, 0, 0, 0, 0, 65],
      ["Kakha Kaladze", 4, "CB", 27, 80, 70, 45, 64, 60, 82, 80, 80],
      ["Alessandro Costacurta", 5, "CB", 39, 78, 58, 40, 62, 56, 82, 74, 70],
      ["Massimo Ambrosini", 23, "CDM", 27, 79, 64, 64, 70, 66, 80, 80, 84],
      ["Rui Costa", 10, "CAM", 33, 83, 64, 76, 88, 84, 40, 62, 72],
      ["Serginho", 27, "LM", 33, 78, 82, 70, 76, 78, 55, 66, 78],
      ["Cristian Brocchi", 32, "CM", 29, 75, 68, 64, 72, 70, 70, 74, 84],
      ["Jon Dahl Tomasson", 15, "ST", 28, 80, 72, 82, 70, 74, 36, 72, 78],
      ["Vikash Dhorasoo", 6, "CM", 31, 74, 66, 62, 76, 72, 64, 62, 80],
    ],
  },
  {
    id: "flamengo-2019",
    name: "Flamengo 2019",
    shortName: "FLA",
    colors: { primary: "#c8102e", secondary: "#111111" },
    // campeão da Libertadores e do Brasileirão com Jorge Jesus: 4-4-2 ofensivo, pressão e linha altas
    tactics: { formation: "4-4-2", mentality: 2, pressing: 5, tempo: 5, width: "wide", passingStyle: "short", defensiveLine: "high" },
    starters: [
      ["Diego Alves", 1, "GK", 34, 80, 0, 0, 0, 0, 0, 0, 70],
      ["Rafinha", 13, "RB", 34, 79, 74, 58, 76, 74, 76, 68, 84],
      ["Rodrigo Caio", 3, "CB", 26, 79, 70, 45, 68, 62, 81, 74, 80],
      ["Pablo Marí", 4, "CB", 26, 77, 52, 45, 66, 52, 79, 80, 76],
      ["Filipe Luís", 16, "LB", 34, 81, 70, 55, 80, 78, 79, 72, 80],
      ["Everton Ribeiro", 7, "RM", 30, 81, 70, 74, 84, 83, 50, 62, 84],
      ["Willian Arão", 5, "CM", 27, 77, 68, 64, 74, 70, 76, 78, 88],
      ["Gerson", 8, "CM", 22, 80, 72, 68, 82, 82, 66, 76, 90],
      ["Giorgian de Arrascaeta", 14, "LM", 25, 83, 78, 80, 84, 86, 45, 64, 84],
      ["Bruno Henrique", 27, "ST", 28, 82, 92, 82, 70, 82, 40, 76, 86],
      ["Gabriel Barbosa", 9, "ST", 23, 83, 80, 86, 70, 82, 38, 74, 84],
    ],
    bench: [
      ["César", 12, "GK", 27, 70, 0, 0, 0, 0, 0, 0, 65],
      ["Thuler", 33, "CB", 20, 68, 66, 40, 56, 52, 70, 72, 74],
      ["Rodinei", 22, "RB", 27, 72, 84, 55, 66, 70, 68, 70, 84],
      ["Renê", 6, "LB", 27, 71, 74, 50, 68, 68, 70, 70, 80],
      ["Piris da Motta", 21, "CDM", 25, 71, 62, 50, 68, 62, 73, 74, 82],
      ["Diego", 10, "CAM", 34, 78, 58, 76, 84, 80, 45, 64, 70],
      ["Reinier", 19, "CAM", 17, 70, 72, 70, 70, 76, 35, 62, 76],
      ["Vitinho", 11, "RW", 26, 75, 84, 72, 70, 80, 35, 62, 80],
      ["Lincoln", 30, "ST", 18, 66, 70, 68, 56, 66, 30, 66, 74],
    ],
  },
  {
    id: "manchester-united-2008",
    name: "Manchester United 2007/08",
    shortName: "MUN",
    colors: { primary: "#da291c", secondary: "#fbe122" },
    // campeão da Champions em Moscou com Ferguson: trio Cristiano, Rooney e Tévez com mobilidade total
    tactics: { formation: "4-3-3", mentality: 1, pressing: 4, tempo: 4, width: "wide", passingStyle: "mixed", defensiveLine: "medium" },
    starters: [
      ["Edwin van der Sar", 1, "GK", 37, 87, 0, 0, 0, 0, 0, 0, 70],
      ["Wes Brown", 6, "RB", 28, 79, 74, 45, 68, 64, 80, 78, 82],
      ["Rio Ferdinand", 5, "CB", 29, 89, 80, 45, 70, 68, 90, 82, 82],
      ["Nemanja Vidić", 15, "CB", 26, 87, 68, 45, 58, 54, 89, 89, 82],
      ["Patrice Evra", 3, "LB", 26, 84, 86, 55, 74, 78, 80, 74, 90],
      ["Paul Scholes", 18, "CM", 33, 86, 60, 82, 90, 80, 66, 68, 82],
      ["Owen Hargreaves", 4, "CDM", 27, 81, 68, 64, 76, 70, 82, 78, 90],
      ["Michael Carrick", 16, "CM", 26, 83, 62, 64, 86, 76, 76, 74, 86],
      ["Cristiano Ronaldo", 7, "RW", 23, 91, 93, 90, 80, 93, 35, 78, 88],
      ["Wayne Rooney", 10, "ST", 22, 88, 82, 87, 82, 86, 45, 82, 90],
      ["Carlos Tévez", 32, "LW", 24, 85, 82, 84, 76, 86, 45, 78, 92],
    ],
    bench: [
      ["Tomasz Kuszczak", 29, "GK", 25, 75, 0, 0, 0, 0, 0, 0, 65],
      ["Gary Neville", 2, "RB", 33, 76, 66, 50, 74, 64, 76, 72, 78],
      ["John O'Shea", 22, "RB", 27, 77, 68, 50, 68, 62, 78, 76, 80],
      ["Mikaël Silvestre", 27, "CB", 30, 77, 72, 40, 62, 58, 78, 76, 76],
      ["Darren Fletcher", 24, "CM", 24, 77, 70, 62, 74, 70, 74, 74, 90],
      ["Anderson", 8, "CM", 20, 77, 72, 64, 76, 80, 62, 72, 84],
      ["Ryan Giggs", 11, "LM", 34, 84, 78, 76, 84, 84, 40, 66, 76],
      ["Park Ji-sung", 13, "RM", 27, 80, 80, 68, 74, 76, 60, 70, 95],
      ["Nani", 17, "RW", 21, 79, 88, 74, 74, 84, 35, 64, 80],
      ["Louis Saha", 9, "ST", 29, 80, 80, 80, 66, 76, 35, 74, 72],
    ],
  },
  {
    id: "corinthians-2012",
    name: "Corinthians 2012",
    shortName: "COR",
    colors: { primary: "#f8f8f8", secondary: "#1c1c1c" },
    // campeão invicto da Libertadores e do Mundial com Tite: 4-2-3-1 compacto e defensivo
    tactics: { formation: "4-2-3-1", mentality: -1, pressing: 3, tempo: 2, width: "narrow", passingStyle: "mixed", defensiveLine: "low" },
    starters: [
      ["Cássio", 12, "GK", 25, 81, 0, 0, 0, 0, 0, 0, 70],
      ["Alessandro", 2, "RB", 32, 74, 72, 50, 68, 66, 75, 72, 84],
      ["Chicão", 3, "CB", 31, 77, 52, 55, 62, 50, 79, 82, 76],
      ["Paulo André", 13, "CB", 28, 76, 62, 45, 60, 54, 78, 78, 78],
      ["Fábio Santos", 6, "LB", 27, 75, 72, 62, 74, 70, 73, 72, 82],
      ["Ralf", 5, "CDM", 28, 78, 66, 50, 70, 64, 80, 78, 92],
      ["Paulinho", 8, "CDM", 24, 81, 74, 72, 74, 72, 78, 80, 94],
      ["Jorge Henrique", 23, "RM", 30, 75, 80, 66, 70, 76, 60, 68, 92],
      ["Danilo", 20, "CAM", 33, 77, 56, 72, 82, 76, 50, 72, 72],
      ["Emerson Sheik", 11, "LM", 33, 78, 82, 76, 70, 80, 40, 70, 80],
      ["Paolo Guerrero", 9, "ST", 28, 81, 74, 82, 70, 76, 40, 84, 82],
    ],
    bench: [
      ["Júlio César", 1, "GK", 27, 72, 0, 0, 0, 0, 0, 0, 65],
      ["Wallace", 4, "CB", 23, 70, 62, 40, 56, 50, 72, 74, 76],
      ["Felipe", 14, "CB", 22, 70, 64, 40, 56, 52, 72, 74, 76],
      ["Edenílson", 15, "RB", 22, 70, 76, 55, 66, 68, 66, 70, 84],
      ["Alex", 26, "CM", 30, 75, 64, 72, 78, 74, 55, 70, 78],
      ["Douglas", 10, "CAM", 30, 74, 62, 72, 80, 76, 40, 62, 70],
      ["Willian", 19, "RM", 25, 72, 80, 66, 66, 74, 45, 64, 82],
      ["Romarinho", 30, "ST", 21, 72, 76, 74, 62, 74, 32, 62, 76],
      ["Liédson", 7, "ST", 34, 74, 70, 78, 60, 70, 30, 66, 72],
    ],
  },
];

function toPlayer(teamId: string, r: Row): Player {
  const [name, number, position, age, target, pace, shooting, passing, dribbling, defending, physical, stamina] = r;
  const attributes: Attributes =
    position === "GK"
      ? { pace: 50, shooting: 20, passing: 55, dribbling: 30, defending: 25, physical: 70, goalkeeping: target, stamina }
      : { pace, shooting, passing, dribbling, defending, physical, goalkeeping: 10, stamina };
  const base: Player = { id: `${teamId}-${number}`, name, number, position, age, attributes };

  // escala os atributos da posição até o overall calculado bater o alvo
  for (let i = 0; i < 20 && overallAt(base) !== target; i++) {
    const k = target / overallAt(base);
    for (const key of Object.keys(attributes) as (keyof Attributes)[]) {
      if (key === "stamina" || (position !== "GK" && key === "goalkeeping")) continue;
      attributes[key] = Math.max(10, Math.min(99, Math.round((attributes[key] ?? 0) * k)));
    }
    if (Math.abs(overallAt(base) - target) <= 1) break;
  }
  return base;
}

for (const t of TEAMS) {
  const starters = t.starters.map((r) => toPlayer(t.id, r));
  const bench = t.bench.map((r) => toPlayer(t.id, r));
  const team: TeamData = {
    id: t.id,
    name: t.name,
    shortName: t.shortName,
    colors: t.colors,
    tactics: t.tactics,
    lineup: starters.map((p) => p.id),
    players: [...starters, ...bench],
  };
  writeFileSync(`tests/fixtures/teams/${t.id}.json`, JSON.stringify(team, null, 2) + "\n");
  console.log(t.name.padEnd(22), team.players.map((p) => `${p.name.split(" ").pop()} ${overallAt(p)}`).join(", "));
}
