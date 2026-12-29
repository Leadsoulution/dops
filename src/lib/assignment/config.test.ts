import { describe, expect, it } from "vitest";
import {
  agentPourCommande,
  groupeDe,
  reglageRenomme,
  CONFIG_PAR_DEFAUT,
  couvreLeJour,
  normaliserConfig,
  type CommandeAAttribuer,
  type ConfigAssignation,
} from "./config";

const commande = (p: Partial<CommandeAAttribuer> = {}): CommandeAAttribuer => ({
  jour: "2026-12-02",
  refs: ["LOR-ONYX-ME"],
  produit: "القلادة السوداء للرجال",
  source: "facebook",
  ville: "Casablanca",
  ...p,
});

const config = (p: Partial<ConfigAssignation> = {}): ConfigAssignation => ({
  ...CONFIG_PAR_DEFAUT,
  ...p,
});

describe("couvreLeJour", () => {
  it("prend tout a partir d'une date", () => {
    const r = { id: "1", du: "2026-12-01", au: "", agents: ["Sanaa"] };
    expect(couvreLeJour(r, "2026-12-01")).toBe(true);
    expect(couvreLeJour(r, "2026-12-31")).toBe(true);
    expect(couvreLeJour(r, "2026-11-30")).toBe(false);
  });

  it("respecte les deux bornes, incluses", () => {
    const r = { id: "1", du: "2026-12-01", au: "2026-12-15", agents: ["Sanaa"] };
    expect(couvreLeJour(r, "2026-12-01")).toBe(true);
    expect(couvreLeJour(r, "2026-12-15")).toBe(true);
    expect(couvreLeJour(r, "2026-12-16")).toBe(false);
  });

  it("accepte une borne de fin seule", () => {
    const r = { id: "1", du: "", au: "2026-12-15", agents: ["Ghizlan"] };
    expect(couvreLeJour(r, "2026-01-01")).toBe(true);
    expect(couvreLeJour(r, "2026-12-16")).toBe(false);
  });

  it("refuse une regle sans aucune borne", () => {
    // Elle prendrait toutes les commandes et viderait les suivantes.
    expect(couvreLeJour({ id: "1", du: "", au: "", agents: ["Sanaa"] }, "2026-12-02")).toBe(false);
  });

  it("supporte un horodatage complet", () => {
    const r = { id: "1", du: "2026-12-01", au: "2026-12-02", agents: ["Sanaa"] };
    expect(couvreLeJour(r, "2026-12-02T16:39:00Z")).toBe(true);
  });
});

describe("agentPourCommande — par date", () => {
  const base = config({
    mode: "Par date",
    reglesDate: [
      { id: "1", du: "2026-12-01", au: "", agents: ["Sanaa"] },
    ],
  });

  it("attribue a partir du jour choisi", () => {
    expect(agentPourCommande(commande({ jour: "2026-12-02" }), base)).toBe("Sanaa");
  });

  it("ne touche pas a ce qui precede", () => {
    expect(agentPourCommande(commande({ jour: "2026-11-30" }), base)).toBeNull();
  });

  it("s'arrete a la premiere periode qui correspond", () => {
    const deux = config({
      mode: "Par date",
      reglesDate: [
        { id: "1", du: "2026-12-01", au: "2026-12-10", agents: ["Ghizlan"] },
        { id: "2", du: "2026-12-01", au: "", agents: ["Sanaa"] },
      ],
    });
    expect(agentPourCommande(commande({ jour: "2026-12-05" }), deux)).toBe("Ghizlan");
    expect(agentPourCommande(commande({ jour: "2026-12-20" }), deux)).toBe("Sanaa");
  });

  it("partage une periode entre plusieurs agentes", () => {
    const partagee = config({
      mode: "Par date",
      reglesDate: [
        { id: "1", du: "2026-12-01", au: "", agents: ["Ghizlan", "Sanaa"] },
      ],
    });
    const compteurs: Record<string, number> = {};
    for (let i = 0; i < 6; i += 1) {
      const agent = agentPourCommande(commande({ jour: "2026-12-05" }), partagee, compteurs);
      if (agent) compteurs[agent] = (compteurs[agent] ?? 0) + 1;
    }
    expect(compteurs).toEqual({ Ghizlan: 3, Sanaa: 3 });
  });

  it("rattrape celle qui est le plus en retard", () => {
    const partagee = config({
      mode: "Par date",
      reglesDate: [
        { id: "1", du: "2026-12-01", au: "", agents: ["Ghizlan", "Sanaa"] },
      ],
    });
    expect(
      agentPourCommande(commande({ jour: "2026-12-05" }), partagee, { Ghizlan: 4 })
    ).toBe("Sanaa");
  });

  it("confie le reste a l'agent de secours quand il y en a un", () => {
    const avecSecours = config({ ...base, secours: "Centrecall" });
    expect(agentPourCommande(commande({ jour: "2026-11-30" }), avecSecours)).toBe(
      "Centrecall"
    );
  });
});

describe("agentPourCommande — autres modes", () => {
  it("par produit, reconnait le code article", () => {
    const c = config({
      mode: "Par produit",
      reglesProduit: [
        { id: "1", label: "Autre chose", sublabel: "LOR-ONYX-ME", agent: "Ghizlan" },
      ],
    });
    expect(agentPourCommande(commande(), c)).toBe("Ghizlan");
  });

  it("par produit, reconnait aussi le nom", () => {
    const c = config({
      mode: "Par produit",
      reglesProduit: [
        { id: "1", label: "القلادة السوداء للرجال", agent: "Sanaa" },
      ],
    });
    expect(agentPourCommande(commande({ refs: [] }), c)).toBe("Sanaa");
  });

  it("par source", () => {
    const c = config({
      mode: "Par source",
      reglesSource: [{ id: "1", label: "Facebook", agent: "Agent Ai" }],
    });
    expect(agentPourCommande(commande(), c)).toBe("Agent Ai");
  });

  it("par region", () => {
    const c = config({
      mode: "Par region",
      reglesRegion: [{ id: "1", label: "casablanca", agent: "Ghizlan" }],
    });
    expect(agentPourCommande(commande(), c)).toBe("Ghizlan");
  });

  it("par pourcentage, tient les proportions", () => {
    const c = config({ mode: "Par pourcentage", poids: { Ghizlan: 30, Sanaa: 10 } });
    const compteurs: Record<string, number> = {};
    for (let i = 0; i < 8; i += 1) {
      const agent = agentPourCommande(commande(), c, compteurs);
      if (agent) compteurs[agent] = (compteurs[agent] ?? 0) + 1;
    }
    expect(compteurs).toEqual({ Ghizlan: 6, Sanaa: 2 });
  });

  it("en manuel, n'attribue rien — pas meme au secours", () => {
    const c = config({ mode: "Manuel", secours: "Centrecall" });
    expect(agentPourCommande(commande(), c)).toBeNull();
  });
});

describe("agentPourCommande — projets", () => {
  // Une commande ne doit jamais aller a une agente qui ne la verrait pas.
  it("ecarte d'une periode l'agente qui n'a pas le projet", () => {
    const c = config({
      mode: "Par date",
      reglesDate: [{ id: "1", du: "2026-12-01", au: "", agents: ["Ghizlan", "Sanaa"] }],
    });
    for (let i = 0; i < 4; i++) {
      expect(agentPourCommande(commande({ autorises: ["Sanaa"] }), c, { Ghizlan: 0, Sanaa: i })).toBe("Sanaa");
    }
  });

  it("ne partage en pourcentage qu'entre les agentes du projet", () => {
    const c = config({ mode: "Par pourcentage", poids: { Ghizlan: 90, Sanaa: 10 } });
    expect(agentPourCommande(commande({ autorises: ["Sanaa"] }), c)).toBe("Sanaa");
  });

  it("laisse sans agente une commande que la regle donnerait a quelqu'un d'autre", () => {
    const c = config({
      mode: "Par produit",
      reglesProduit: [{ id: "1", label: "x", sublabel: "LOR-ONYX-ME", agent: "Ghizlan" }],
    });
    expect(agentPourCommande(commande({ autorises: ["Sanaa"] }), c)).toBeNull();
  });

  it("ne prend l'agente de secours que si elle a le projet", () => {
    const c = config({ mode: "Par source", reglesSource: [], secours: "Ghizlan" });
    expect(agentPourCommande(commande({ autorises: ["Sanaa"] }), c)).toBeNull();
    expect(agentPourCommande(commande({ autorises: ["Ghizlan"] }), c)).toBe("Ghizlan");
  });

  it("sans liste d'autorisees, rien ne change", () => {
    const c = config({ mode: "Par pourcentage", poids: { Ghizlan: 100 } });
    expect(agentPourCommande(commande(), c)).toBe("Ghizlan");
  });
});

describe("normaliserConfig", () => {
  it("rend le reglage par defaut d'un contenu vide", () => {
    expect(normaliserConfig(null)).toEqual(CONFIG_PAR_DEFAUT);
    expect(normaliserConfig({})).toEqual(CONFIG_PAR_DEFAUT);
  });

  it("refuse un mode inconnu", () => {
    expect(normaliserConfig({ mode: "Par horoscope" }).mode).toBe("Par pourcentage");
  });

  it("ecarte une regle de date sans agent ou sans borne", () => {
    const c = normaliserConfig({
      reglesDate: [
        { id: "1", du: "2026-12-01", au: "", agents: ["Sanaa"] },
        { id: "2", du: "2026-12-01", au: "", agents: [] },
        { id: "3", du: "", au: "", agents: ["Ghizlan"] },
      ],
    });
    expect(c.reglesDate).toHaveLength(1);
    expect(c.reglesDate[0].agents).toEqual(["Sanaa"]);
  });

  it("reprend un reglage ecrit au singulier", () => {
    // Les premiers reglages enregistres portaient `agent`, avant que
    // plusieurs personnes puissent se partager une periode.
    const c = normaliserConfig({
      reglesDate: [{ id: "1", du: "2026-12-01", au: "", agent: "Sanaa" }],
    });
    expect(c.reglesDate[0].agents).toEqual(["Sanaa"]);
  });

  it("ne garde qu'une fois une agente citee deux fois", () => {
    const c = normaliserConfig({
      reglesDate: [
        { id: "1", du: "2026-12-01", au: "", agents: ["Sanaa", "Sanaa", "Ghizlan"] },
      ],
    });
    expect(c.reglesDate[0].agents).toEqual(["Sanaa", "Ghizlan"]);
  });

  it("ecarte une regle de valeur incomplete", () => {
    const c = normaliserConfig({
      reglesProduit: [
        { id: "1", label: "Magic heart", agent: "Sanaa" },
        { id: "2", label: "", agent: "Sanaa" },
      ],
    });
    expect(c.reglesProduit).toHaveLength(1);
  });

  it("remet un poids aberrant a zero", () => {
    expect(normaliserConfig({ poids: { Sanaa: -5, Ghizlan: 10 } }).poids).toEqual({
      Sanaa: 0,
      Ghizlan: 10,
    });
  });

  it("garde les nombres de la reassignation", () => {
    const c = normaliserConfig({ retourEnFile: 45, tentatives: 2, transfert: 6 });
    expect([c.retourEnFile, c.tentatives, c.transfert]).toEqual([45, 2, 6]);
  });
});

/**
 * Renommer un compte ne doit pas rendre ses commandes orphelines : la
 * cloison compare la colonne "affectee a" au nom du compte connecte,
 * et deux noms qui ne concordent plus vident l'application de la
 * personne concernee.
 */
describe("reglageRenomme", () => {
  const complet = config({
    mode: "Par date",
    poids: { amine: 10, Sanaa: 10 },
    exclus: ["amine"],
    secours: "amine",
    reglesDate: [
      { id: "1", du: "2026-11-30", au: "", agents: ["Agent Ai", "amine"] },
    ],
    reglesProduit: [{ id: "p", label: "magic heart", agent: "amine" }],
    reglesSource: [{ id: "s", label: "facebook", agent: "amine" }],
    reglesRegion: [{ id: "r", label: "Casablanca", agent: "amine" }],
  });

  it("remplace le nom partout ou il apparait", () => {
    const apres = reglageRenomme(complet, "amine", "Mariam");
    expect(apres.reglesDate[0].agents).toEqual(["Agent Ai", "Mariam"]);
    expect(apres.reglesProduit[0].agent).toBe("Mariam");
    expect(apres.reglesSource[0].agent).toBe("Mariam");
    expect(apres.reglesRegion[0].agent).toBe("Mariam");
    expect(apres.exclus).toEqual(["Mariam"]);
    expect(apres.secours).toBe("Mariam");
    expect(apres.poids).toEqual({ Mariam: 10, Sanaa: 10 });
  });

  it("ne touche pas aux autres", () => {
    const apres = reglageRenomme(complet, "amine", "Mariam");
    expect(apres.poids.Sanaa).toBe(10);
    expect(apres.reglesDate[0].agents[0]).toBe("Agent Ai");
  });

  it("ne fait rien quand il n'y a rien a renommer", () => {
    expect(reglageRenomme(complet, "amine", "amine")).toBe(complet);
    expect(reglageRenomme(complet, "", "Mariam")).toBe(complet);
    expect(reglageRenomme(complet, "amine", "  ")).toBe(complet);
  });
});

/**
 * Qui voit quoi.
 *
 * La cloison separe par groupe de travail, pas personne par personne :
 * deux agentes sur la meme periode se relaient sur les memes clients,
 * et deux files etanches auraient fait rappeler les uns deux fois et
 * les autres jamais.
 */
describe("groupeDe", () => {
  const equipe = config({
    mode: "Par date",
    reglesDate: [
      {
        id: "1",
        du: "2026-01-01",
        au: "2026-11-29",
        agents: ["Centrecall", "Agent Ai", "Ghizlan", "Sanaa"],
      },
      { id: "2", du: "2026-11-30", au: "", agents: ["Agent Ai", "Mariam"] },
    ],
  });

  it("donne a une agente la vue de sa periode", () => {
    expect(groupeDe(equipe, "Ghizlan")?.sort()).toEqual([
      "Agent Ai",
      "Centrecall",
      "Ghizlan",
      "Sanaa",
    ]);
  });

  it("tient Mariam a l'ecart des commandes d'avant", () => {
    expect(groupeDe(equipe, "Mariam")?.sort()).toEqual(["Agent Ai", "Mariam"]);
  });

  it("reunit les deux periodes pour qui travaille sur les deux", () => {
    expect(groupeDe(equipe, "Agent Ai")?.sort()).toEqual([
      "Agent Ai",
      "Centrecall",
      "Ghizlan",
      "Mariam",
      "Sanaa",
    ]);
  });

  it("ouvre tout a un compte designe", () => {
    const avecVue = config({ ...equipe, voientTout: ["Agent Ai"] });
    expect(groupeDe(avecVue, "Agent Ai")).toBeNull();
    expect(groupeDe(avecVue, "Ghizlan")).not.toBeNull();
  });

  it("laisse a elle-meme une agente qu'aucune regle ne nomme", () => {
    expect(groupeDe(equipe, "Inconnue")).toEqual(["Inconnue"]);
  });

  it("ne groupe pas hors du mode date", () => {
    // Les regles des autres modes dorment : s'en servir ferait voir a
    // une agente les commandes d'un groupe auquel elle n'appartient pas.
    const parts = config({ ...equipe, mode: "Par pourcentage" });
    expect(groupeDe(parts, "Ghizlan")).toEqual(["Ghizlan"]);
  });
});
