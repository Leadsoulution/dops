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
    expect(dansLaPortee({ assignedTo: "Sanaa" }, ["Ghizlan", "Sanaa"])).toBe(true);
  });

  it("laisse une agente agir sur ses commandes", () => {
    expect(dansLaPortee({ assignedTo: "Ghizlan" }, ["Ghizlan"])).toBe(true);
  });

  it("refuse la commande d'une collegue d'un autre groupe", () => {
    expect(dansLaPortee({ assignedTo: "Sanaa" }, ["Ghizlan"])).toBe(false);
  });

  it("refuse une commande qui n'est affectee a personne", () => {
    // Une commande en attente d'affectation appartient a l'equipe, pas
    // a la premiere qui ouvre la liste.
    expect(dansLaPortee({ assignedTo: "" }, ["Ghizlan"])).toBe(false);
    expect(dansLaPortee({ assignedTo: null }, ["Ghizlan"])).toBe(false);
    expect(dansLaPortee({}, ["Ghizlan"])).toBe(false);
  });

  it("ne confond pas deux noms proches", () => {
    expect(dansLaPortee({ assignedTo: "Ghizlan B" }, ["Ghizlan"])).toBe(false);
  });
});
