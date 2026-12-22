import type { TeamData } from "@seja/engine/types";
import realMadrid2017 from "./teams/real-madrid-2017.json";
import saoPaulo2005 from "./teams/sao-paulo-2005.json";
import tottenham2019 from "./teams/tottenham-2019.json";
import santos2011 from "./teams/santos-2011.json";
import barcelona2011 from "./teams/barcelona-2011.json";
import milan2005 from "./teams/milan-2005.json";
import flamengo2019 from "./teams/flamengo-2019.json";
import manUnited2008 from "./teams/manchester-united-2008.json";
import corinthians2012 from "./teams/corinthians-2012.json";

/** Elencos históricos: só para testes e calibragem do motor. */
export const HISTORIC_TEAMS: TeamData[] = [
  realMadrid2017,
  tottenham2019,
  saoPaulo2005,
  santos2011,
  barcelona2011,
  milan2005,
  flamengo2019,
  manUnited2008,
  corinthians2012,
] as TeamData[];
