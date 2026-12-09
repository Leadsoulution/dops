import { describe, expect, it } from "vitest";
import {
  assignesPermis,
  enRetard,
  peutSupprimer,
  peutVoir,
  positionEntre,
  trierTaches,
} from "./taches";
import { canAccess, effectiveAccess, firstAllowedHref, ALL_SECTION_KEYS } from "./access";

const admin = { id: "a", role: "Admin" };
const agent = { id: "g", role: "Agent" };

describe("qui voit quelle tache", () => {
  it("un administrateur voit toutes les taches", () => {
    expect(peutVoir(admin, { assigneeIds: ["x"] })).toBe(true);
    expect(peutVoir(admin, { assigneeIds: [] })).toBe(true);
  });

  it("un agent ne voit que les siennes", () => {
    expect(peutVoir(agent, { assigneeIds: ["g", "x"] })).toBe(true);
    expect(peutVoir(agent, { assigneeIds: ["x"] })).toBe(false);
    expect(peutVoir(agent, { assigneeIds: [] })).toBe(false);
  });

  it("un agent voit les sous-taches de sa tache", () => {
    expect(peutVoir(agent, { assigneeIds: ["x"] }, { assigneeIds: ["g"] })).toBe(true);
    expect(peutVoir(agent, { assigneeIds: ["x"] }, { assigneeIds: ["y"] })).toBe(false);
  });
});

describe("assigner", () => {
  it("un administrateur assigne qui il veut, sans doublon", () => {
    expect(assignesPermis(admin, ["x", "y", "x"])).toEqual(["x", "y"]);
  });

  it("un agent ne peut assigner que lui-meme", () => {
    expect(assignesPermis(agent, ["x"])).toEqual(["g"]);
    expect(assignesPermis(agent, [])).toEqual(["g"]);
  });
});

describe("supprimer", () => {
  it("l'administrateur ou l'auteur", () => {
    expect(peutSupprimer(admin, { createdBy: "x" })).toBe(true);
    expect(peutSupprimer(agent, { createdBy: "g" })).toBe(true);
    expect(peutSupprimer(agent, { createdBy: "x" })).toBe(false);
  });
});

describe("echeance", () => {
  it("en retard seulement si depassee et pas terminee", () => {
    expect(enRetard({ dueDate: "2026-12-08", status: "a_faire" }, "2026-12-09")).toBe(true);
    expect(enRetard({ dueDate: "2026-12-09", status: "a_faire" }, "2026-12-09")).toBe(false);
    expect(enRetard({ dueDate: "2026-12-08", status: "termine" }, "2026-12-09")).toBe(false);
    expect(enRetard({ dueDate: null, status: "a_faire" }, "2026-12-09")).toBe(false);
  });
});

describe("ordre dans une colonne", () => {
  it("glisse une tache entre deux autres", () => {
    expect(positionEntre(1, 3)).toBe(2);
    expect(positionEntre(null, 5)).toBeLessThan(5);
    expect(positionEntre(5, null)).toBeGreaterThan(5);
  });

  it("trie par position puis par anciennete", () => {
    const t = trierTaches([
      { position: 2, createdAt: "b" },
      { position: 1, createdAt: "z" },
      { position: 2, createdAt: "a" },
    ]);
    expect(t.map((x) => x.createdAt)).toEqual(["z", "a", "b"]);
  });
});

describe("la page Taches est ouverte a tous", () => {
  it("meme a un agent sans aucune case cochee", () => {
    const sansRien = { role: "Agent", pageAccess: [] };
    expect(effectiveAccess(sansRien)).toContain("taches");
    expect(canAccess(sansRien, "/taches")).toBe(true);
  });

  it("n'est pas une case a cocher", () => {
    expect(ALL_SECTION_KEYS).not.toContain("taches");
  });

  it("ne devient pas la page d'arrivee d'un agent qui a d'autres pages", () => {
    expect(firstAllowedHref({ role: "Agent", pageAccess: ["confirmation"] })).toBe("/confirmation");
    expect(firstAllowedHref({ role: "Agent", pageAccess: [] })).toBe("/taches");
  });
});
