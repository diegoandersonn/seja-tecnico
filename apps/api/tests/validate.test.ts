import { describe, expect, it } from "vitest";
import { WORLD } from "@seja/data";
import { autoLineup } from "@seja/engine";
import { GameError, sanitizeTeamChoice } from "../src/game/validate";

describe("validação de ações do jogo", () => {
  it("rejeita escalação com jogador fora do elenco", () => {
    const team = WORLD.squads.flamengo;
    const lineup = autoLineup(team, team.tactics.formation);
    lineup[0] = "jogador-inexistente";

    expect(() => sanitizeTeamChoice(team, team.tactics, lineup)).toThrow(GameError);
  });
});
