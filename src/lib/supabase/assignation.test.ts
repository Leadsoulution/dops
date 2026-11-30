import { describe, expect, it } from "vitest";
import { vi } from "vitest";

vi.mock("./server", () => ({
  getSupabaseServerClient: () => ({ from: () => ({}) }),
  isSupabaseServerConfigured: false,
}));

import {
  commandeDepuisLead,
  jourDeLaCommande,
  refsDeLaCommande,
} from "./assignation";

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

/**
 * La date qui decide a qui revient une commande.
 *
 * Une fournee importee a une heure du matin portait un seul horodatage
 * d'arrivee alors qu'elle contenait des commandes de la veille : une
 * regle "a partir du 30" les a toutes prises pour des commandes du 30,
 * quand l'ecran affichait bien le 29.
 */
describe("jourDeLaCommande", () => {
  it("lit la date francaise affichee sur la commande", () => {
    expect(jourDeLaCommande("29 nov. 2026, 23:44")).toBe("2026-11-29");
    expect(jourDeLaCommande("30 nov. 2026, 00:17")).toBe("2026-11-30");
  });

  it("prefere la date de la commande a celle de son arrivee", () => {
    // Les deux commandes ci-dessus sont entrees dans la meme fournee.
    expect(jourDeLaCommande("29 nov. 2026, 23:44", "2026-11-30T01:16:48Z")).toBe(
      "2026-11-29"
    );
  });

  it("lit aussi le format des colis importes du transporteur", () => {
    expect(jourDeLaCommande("2026-09-11 16:12")).toBe("2026-09-11");
  });

  it("se rabat sur l'arrivee quand la date est illisible", () => {
    expect(jourDeLaCommande(null, "2026-11-30T01:16:48Z")).toBe("2026-11-30");
    expect(jourDeLaCommande("", "2026-11-30T01:16:48Z")).toBe("2026-11-30");
  });

  it("rend une chaine vide quand on ne sait rien", () => {
    expect(jourDeLaCommande(null)).toBe("");
  });
});
