import { describe, expect, it } from "vitest";
import {
  agentPourCommande,
  partageEnPourcentage,
  type Regle,
} from "./regles";

const produit = (p: Partial<Regle> = {}): Regle => ({
  id: "r1",
  position: 1,
  porte: "produit",
  active: true,
  agent: "Ghizlan",
  produitRef: "LOR-ONYX-ME",
  ...p,
});

describe("agentPourCommande", () => {
  it("attribue par code article", () => {
    expect(
      agentPourCommande({ jour: "2026-12-02", refs: ["LOR-ONYX-ME"] }, [produit()])
    ).toBe("Ghizlan");
  });

  it("ignore la casse et les espaces du code article", () => {
    expect(
      agentPourCommande({ jour: "2026-12-02", refs: [" lor-onyx-me "] }, [produit()])
    ).toBe("Ghizlan");
  });

  it("attribue a partir d'une date", () => {
    const regle = produit({ porte: "date", agent: "Sanaa", duJour: "2026-12-01" });
    expect(agentPourCommande({ jour: "2026-12-02", refs: [] }, [regle])).toBe("Sanaa");
    expect(agentPourCommande({ jour: "2026-11-30", refs: [] }, [regle])).toBeNull();
  });

  it("respecte la borne de fin", () => {
    const regle = produit({
      porte: "date",
      agent: "Sanaa",
      duJour: "2026-12-01",
      auJour: "2026-12-15",
    });
    expect(agentPourCommande({ jour: "2026-12-15", refs: [] }, [regle])).toBe("Sanaa");
    expect(agentPourCommande({ jour: "2026-12-16", refs: [] }, [regle])).toBeNull();
  });

  it("refuse une regle de date sans aucune borne", () => {
    // Elle prendrait toutes les commandes et viderait les suivantes.
    const regle = produit({ porte: "date", agent: "Sanaa", duJour: "", auJour: "" });
    expect(agentPourCommande({ jour: "2026-12-02", refs: [] }, [regle])).toBeNull();
  });

  it("s'arrete a la premiere regle qui correspond", () => {
    const regles: Regle[] = [
      produit({ id: "a", position: 1, agent: "Ghizlan" }),
      produit({
        id: "b",
        position: 2,
        porte: "date",
        agent: "Sanaa",
        duJour: "2026-01-01",
      }),
    ];
    expect(
      agentPourCommande({ jour: "2026-12-02", refs: ["LOR-ONYX-ME"] }, regles)
    ).toBe("Ghizlan");
  });

  it("suit l'ordre choisi, pas l'ordre du tableau", () => {
    const regles: Regle[] = [
      produit({ id: "a", position: 2, agent: "Ghizlan" }),
      produit({
        id: "b",
        position: 1,
        porte: "date",
        agent: "Sanaa",
        duJour: "2026-01-01",
      }),
    ];
    expect(
      agentPourCommande({ jour: "2026-12-02", refs: ["LOR-ONYX-ME"] }, regles)
    ).toBe("Sanaa");
  });

  it("saute une regle eteinte", () => {
    const regles: Regle[] = [
      produit({ id: "a", position: 1, agent: "Ghizlan", active: false }),
      produit({ id: "b", position: 2, agent: "Sanaa" }),
    ];
    expect(
      agentPourCommande({ jour: "2026-12-02", refs: ["LOR-ONYX-ME"] }, regles)
    ).toBe("Sanaa");
  });

  it("ne laisse pas une commande a personne quand rien ne correspond", () => {
    expect(
      agentPourCommande({ jour: "2026-12-02", refs: ["AUTRE"] }, [produit()])
    ).toBeNull();
  });
});

describe("partageEnPourcentage", () => {
  const parts = [
    { agent: "Ghizlan", part: 60 },
    { agent: "Sanaa", part: 40 },
  ];

  it("commence par la premiere de la liste", () => {
    expect(partageEnPourcentage(parts, {})).toBe("Ghizlan");
  });

  it("donne la suivante a celle qui est le plus en retard", () => {
    expect(partageEnPourcentage(parts, { Ghizlan: 1 })).toBe("Sanaa");
  });

  it("tient les proportions sur dix commandes", () => {
    const compteurs: Record<string, number> = {};
    for (let i = 0; i < 10; i += 1) {
      const agent = partageEnPourcentage(parts, compteurs);
      if (agent) compteurs[agent] = (compteurs[agent] ?? 0) + 1;
    }
    expect(compteurs).toEqual({ Ghizlan: 6, Sanaa: 4 });
  });

  it("ignore une part a zero", () => {
    const seule = [
      { agent: "Ghizlan", part: 100 },
      { agent: "Sanaa", part: 0 },
    ];
    expect(partageEnPourcentage(seule, { Ghizlan: 50 })).toBe("Ghizlan");
  });

  it("rend null quand la repartition est vide", () => {
    expect(partageEnPourcentage([], {})).toBeNull();
    expect(partageEnPourcentage([{ agent: "", part: 50 }], {})).toBeNull();
  });
});
