import { describe, expect, it } from "vitest";
import { vi } from "vitest";

vi.mock("./server", () => ({
  getSupabaseServerClient: () => ({ from: () => ({}) }),
  isSupabaseServerConfigured: false,
}));

import { commandeDepuisLead, refsDeLaCommande } from "./assignation";

/**
 * `stock_items` est une chaine, pas une liste : c'est elle qui dit ce
 * qui part reellement du stock, et donc a qui la commande revient quand
 * l'attribution se fait par produit.
 */
describe("refsDeLaCommande", () => {
  it("lit une reference seule", () => {
    expect(refsDeLaCommande("LOR-ARJ:2")).toEqual(["LOR-ARJ"]);
  });

  it("lit plusieurs articles", () => {
    expect(refsDeLaCommande("LOR-ARJ:2,1FKNOG:1")).toEqual([
      "LOR-ARJ",
      "1FKNOG",
    ]);
  });

  it("tolere les espaces et une quantite absente", () => {
    expect(refsDeLaCommande(" LOR-ARJ , 1FKNOG:1 ")).toEqual([
      "LOR-ARJ",
      "1FKNOG",
    ]);
  });

  it("rend une liste vide quand la colonne est vide", () => {
    expect(refsDeLaCommande(null)).toEqual([]);
    expect(refsDeLaCommande("")).toEqual([]);
  });
});

describe("commandeDepuisLead", () => {
  it("date la commande du jour et retient ce qui sert aux regles", () => {
    const c = commandeDepuisLead({
      productName: "magic heart",
      stockItems: "LOR-MOOD-HEART:1",
      source: "facebook",
      ville: "Casablanca",
    });
    expect(c.refs).toEqual(["LOR-MOOD-HEART"]);
    expect(c.produit).toBe("magic heart");
    expect(c.source).toBe("facebook");
    expect(c.ville).toBe("Casablanca");
    expect(c.jour).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("supporte une commande dont on ne sait presque rien", () => {
    const c = commandeDepuisLead({});
    expect(c.refs).toEqual([]);
    expect(c.produit).toBe("");
  });
});
