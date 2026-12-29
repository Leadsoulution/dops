import { describe, expect, it } from "vitest";
import { dansLaPortee } from "./portee";

/**
 * La cloison entre groupes de travail. Ce qui se joue ici n'est pas un
 * confort d'affichage : une commande visible est une commande
 * modifiable.
 */
describe("dansLaPortee", () => {
  it("laisse tout passer a qui n'a pas de portee", () => {
    expect(dansLaPortee({ assignedTo: "Ghizlan" }, null)).toBe(true);
    expect(dansLaPortee({ assignedTo: "" }, null)).toBe(true);
  });

  it("laisse une agente agir sur les commandes de son groupe", () => {
    // Ghizlan et Sanaa se partagent la meme periode : elles se
    // relaient sur les memes clients.
    expect(dansLaPortee({ assignedTo: "Sanaa", projetId: "P1" }, { agents: ["Ghizlan", "Sanaa"], projets: ["P1"] })).toBe(true);
  });

  it("laisse une agente agir sur ses commandes", () => {
    expect(dansLaPortee({ assignedTo: "Ghizlan", projetId: "P1" }, { agents: ["Ghizlan"], projets: ["P1"] })).toBe(true);
  });

  it("refuse la commande d'une collegue d'un autre groupe", () => {
    expect(dansLaPortee({ assignedTo: "Sanaa", projetId: "P1" }, { agents: ["Ghizlan"], projets: ["P1"] })).toBe(false);
  });

  it("refuse une commande qui n'est affectee a personne", () => {
    // Une commande en attente d'affectation appartient a l'equipe, pas
    // a la premiere qui ouvre la liste.
    expect(dansLaPortee({ assignedTo: "", projetId: "P1" }, { agents: ["Ghizlan"], projets: ["P1"] })).toBe(false);
    expect(dansLaPortee({ assignedTo: null, projetId: "P1" }, { agents: ["Ghizlan"], projets: ["P1"] })).toBe(false);
    expect(dansLaPortee({ projetId: "P1" }, { agents: ["Ghizlan"], projets: ["P1"] })).toBe(false);
  });

  it("ne confond pas deux noms proches", () => {
    expect(dansLaPortee({ assignedTo: "Ghizlan B", projetId: "P1" }, { agents: ["Ghizlan"], projets: ["P1"] })).toBe(false);
  });

  it("refuse une commande d'un projet qui n'est pas le sien", () => {
    // Meme attribuee a son groupe : le projet ferme la porte.
    expect(
      dansLaPortee({ assignedTo: "Ghizlan", projetId: "P2" }, { agents: ["Ghizlan"], projets: ["P1"] })
    ).toBe(false);
  });

  it("ne laisse rien voir a une agente sans projet", () => {
    expect(dansLaPortee({ assignedTo: "Ghizlan", projetId: "P1" }, { agents: ["Ghizlan"], projets: [] })).toBe(false);
  });

  it("laisse voir toutes les commandes de ses projets", () => {
    const portee = { agents: ["Ghizlan"], projets: ["P1", "P2"] };
    expect(dansLaPortee({ assignedTo: "Ghizlan", projetId: "P1" }, portee)).toBe(true);
    expect(dansLaPortee({ assignedTo: "Ghizlan", projetId: "P2" }, portee)).toBe(true);
  });
});
