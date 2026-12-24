import { describe, it, expect } from "vitest";
import {
  appliquerMontant,
  bornesFinance,
  calculer,
  conflitsPub,
  evolution,
  JOUR_VIDE,
  montantEnVigueur,
  partsDepense,
  partsEnCentimes,
  regrouper,
  semaineDe,
  type Charge,
  type Depense,
  type Jour,
} from "./profit";

// Valeurs d'exemple : elles n'existent que dans ce test.
const jour = (j: string, n: Partial<Jour> = {}): Jour => ({ jour: j, ...JOUR_VIDE, ...n });

const charge = (
  id: string,
  base: Charge["base"],
  montant: number | null,
  ordre = 0
): Charge => ({
  id,
  nom: id,
  base,
  active: true,
  ordre,
  montants: montant === null ? [] : [{ montant, depuis: null }],
});

const pub = (id: string, debut: string, fin: string, montant: number, plateforme: Depense["plateforme"] = "meta"): Depense => ({
  id,
  type: "pub",
  plateforme,
  libelle: null,
  montant,
  debut,
  fin,
  note: null,
});

const EXEMPLE = jour("2026-12-10", {
  leads: 819,
  confirmees: 552,
  livrees: 215,
  ca: 44118,
  speedafExpediees: 548,
  speedafLivrees: 215,
  speedafRetournees: 214,
});

const CHARGES = [
  charge("Call Center", "livree", 15, 1),
  charge("Shipping", "livree", 35, 2),
  charge("Fulfillment", "confirmee", 10, 3),
  charge("Product", "livree", 30, 4),
];

describe("calculer", () => {
  it("retrouve l'exemple : 22 720 de charges, 21 398 de profit", () => {
    const r = calculer([EXEMPLE], CHARGES, [], "2026-12-10", "2026-12-10");
    expect(r.lignes.map((l) => l.total)).toEqual([3225, 7525, 5520, 6450]);
    expect(r.totalCharges).toBe(22720);
    expect(r.profit).toBe(21398);
    expect(r.lignes[2].segments).toEqual([{ nombre: 552, montant: 10 }]);
  });

  it("donne les taux de reference, arrondis comme la Confirmation", () => {
    const r = calculer([EXEMPLE], CHARGES, [], "2026-12-10", "2026-12-10");
    expect(r.tauxConfirmation).toBe(67);
    // Taux final Speedaf : 215 livrees sur 215 + 214 abouties ; les
    // colis encore en route n'y entrent pas.
    expect(r.tauxLivraison).toBe(50);
  });

  it("affiche un tiret plutot que de diviser par zero", () => {
    const r = calculer([], CHARGES, [], "2026-12-01", "2026-12-03");
    expect(r.parJour).toHaveLength(3);
    expect(r.profit).toBe(0);
    expect(r.profitParLivree).toBeNull();
    expect(r.roas).toBeNull();
    expect(r.roi).toBeNull();
    expect(r.cpl).toBeNull();
    expect(r.pubParLivree).toBeNull();
    expect(r.tauxConfirmation).toBeNull();
    expect(r.tauxLivraison).toBeNull();
    expect(r.joursSansPub).toEqual([]);
  });

  it("signale une charge vide sans la compter", () => {
    const r = calculer(
      [EXEMPLE],
      [charge("Call Center", "livree", 15), charge("Shipping", "livree", null)],
      [],
      "2026-12-10",
      "2026-12-10"
    );
    expect(r.chargesNonRenseignees).toEqual(["Shipping"]);
    expect(r.totalCharges).toBe(3225);
  });

  it("compte une charge ajoutee, et ignore une charge desactivee", () => {
    const emballage = charge("Emballage", "retournee", 5, 9);
    const off = { ...charge("Ancienne", "lead", 100), active: false };
    const r = calculer(
      [jour("2026-12-10", { retournees: 40 })],
      [emballage, off],
      [],
      "2026-12-10",
      "2026-12-10"
    );
    expect(r.lignes.map((l) => l.nom)).toEqual(["Emballage"]);
    expect(r.totalCharges).toBe(200);
  });

  it("applique a chaque commande le montant en vigueur a sa date de creation", () => {
    const c: Charge = {
      ...charge("Shipping", "livree", null),
      montants: appliquerMontant([], 40, "depuis", "2026-12-02"),
    };
    // Premiere valeur : tout l'historique, meme si "depuis" etait demande.
    expect(c.montants).toEqual([{ montant: 40, depuis: null }]);
    c.montants = appliquerMontant(c.montants, 30, "depuis", "2026-12-02");
    const r = calculer(
      [jour("2026-12-01", { livrees: 10 }), jour("2026-12-02", { livrees: 5 })],
      [c],
      [],
      "2026-12-01",
      "2026-12-02"
    );
    expect(r.totalCharges).toBe(10 * 40 + 5 * 30);
    expect(r.lignes[0].segments).toEqual([
      { nombre: 10, montant: 40 },
      { nombre: 5, montant: 30 },
    ]);

    // "Corriger tout l'historique" remplace tous les montants.
    const corrige = { ...c, montants: appliquerMontant(c.montants, 20, "historique") };
    expect(corrige.montants).toEqual([{ montant: 20, depuis: null }]);
    expect(
      calculer([jour("2026-12-01", { livrees: 10 }), jour("2026-12-02", { livrees: 5 })], [corrige], [], "2026-12-01", "2026-12-02").totalCharges
    ).toBe(300);
  });

  it("calcule ROAS, ROI, CPL et cout pub par livree", () => {
    const r = calculer(
      [jour("2026-12-10", { leads: 100, livrees: 20, ca: 4000 })],
      [],
      [pub("p", "2026-12-10", "2026-12-10", 1000)],
      "2026-12-10",
      "2026-12-10"
    );
    expect(r.profit).toBe(3000);
    expect(r.roas).toBe(4);
    expect(r.roi).toBe(300);
    expect(r.cpl).toBe(10);
    expect(r.pubParLivree).toBe(50);
    expect(r.profitParLivree).toBe(150);
  });

  it("signale les jours avec commandes et sans Ad Spend", () => {
    const r = calculer(
      [jour("2026-12-01", { leads: 3 }), jour("2026-12-02", { leads: 4 })],
      [],
      [pub("p", "2026-12-02", "2026-12-02", 100)],
      "2026-12-01",
      "2026-12-03"
    );
    expect(r.joursSansPub).toEqual(["2026-12-01"]);
  });

  it("ne compte d'une semaine que les jours de la periode", () => {
    const semaine = pub("p", "2026-11-30", "2026-12-06", 700);
    expect(calculer([], [], [semaine], "2026-12-01", "2026-12-31").adSpend).toBe(600);
  });

  it("repartit une charge fixe mensuelle sur les jours du mois", () => {
    const loyer = charge("Loyer", "fixe", 3100);
    expect(calculer([], [loyer], [], "2026-12-01", "2026-12-31").totalCharges).toBe(3100);
    expect(calculer([], [loyer], [], "2026-12-01", "2026-12-10").totalCharges).toBe(1000);
  });
});

describe("bornesFinance", () => {
  it("ignore tout ce qui precede le premier jour suivi", () => {
    expect(bornesFinance("2026-12-01", "2026-12-31", "2026-12-24")).toEqual({
      debut: "2026-12-24",
      fin: "2026-12-31",
      precedente: { debut: "2026-12-24", fin: "2026-12-23" },
    });
  });

  it("Maximum part du premier jour suivi", () => {
    expect(bornesFinance(undefined, "2026-12-24", "2026-12-24").debut).toBe("2026-12-24");
  });

  it("rend une periode vide si elle est entierement avant", () => {
    const b = bornesFinance("2026-12-23", "2026-12-23", "2026-12-24");
    expect(b.debut > b.fin).toBe(true);
    const r = calculer([], [charge("Loyer", "fixe", 3100)], [pub("p", "2026-11-30", "2026-12-06", 700)], b.debut, b.fin);
    expect(r.parJour).toEqual([]);
    expect(r.totalCharges).toBe(0);
  });

  it("garde une periode precedente apres le premier jour", () => {
    expect(bornesFinance("2027-01-10", "2027-01-12", "2026-12-24").precedente).toEqual({
      debut: "2027-01-07",
      fin: "2027-01-09",
    });
  });
});

describe("repartition des depenses", () => {
  it("rend exactement le montant saisi", () => {
    const parts = partsEnCentimes(1000, 7);
    expect(parts.reduce((s, c) => s + c, 0)).toBe(100000);
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
  });

  it("partage une semaine a cheval sur deux mois", () => {
    const { debut, fin } = semaineDe("2026-12-02");
    expect({ debut, fin }).toEqual({ debut: "2026-11-30", fin: "2026-12-06" });
    const parts = partsDepense(pub("p", debut, fin, 1234.56));
    expect([...parts.keys()]).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect([...parts.values()].reduce((s, c) => s + c, 0)).toBe(123456);
    const nov = calculer([], [], [pub("p", debut, fin, 1234.56)], "2026-11-01", "2026-11-30").adSpend;
    const dec = calculer([], [], [pub("p", debut, fin, 1234.56)], "2026-12-01", "2026-12-31").adSpend;
    expect(Math.round((nov + dec) * 100)).toBe(123456);
  });

  it("le lundi et le dimanche de la semaine", () => {
    expect(semaineDe("2026-12-06")).toEqual({ debut: "2026-11-30", fin: "2026-12-06" });
    expect(semaineDe("2026-12-07")).toEqual({ debut: "2026-12-07", fin: "2026-12-13" });
  });
});

describe("saisie en double", () => {
  const existantes = [pub("a", "2026-11-30", "2026-12-06", 700), pub("b", "2026-12-03", "2026-12-03", 50, "tiktok")];

  it("repere un jour deja saisi sur la meme plateforme", () => {
    const c = conflitsPub({ type: "pub", plateforme: "meta", debut: "2026-12-05", fin: "2026-12-05" }, existantes);
    expect(c.map((d) => d.id)).toEqual(["a"]);
  });

  it("laisse passer une autre plateforme, un autre jour, ou la saisie modifiee", () => {
    expect(conflitsPub({ type: "pub", plateforme: "google", debut: "2026-12-03", fin: "2026-12-03" }, existantes)).toEqual([]);
    expect(conflitsPub({ type: "pub", plateforme: "meta", debut: "2026-12-07", fin: "2026-12-13" }, existantes)).toEqual([]);
    expect(conflitsPub({ type: "pub", plateforme: "meta", debut: "2026-12-01", fin: "2026-12-01" }, existantes, "a")).toEqual([]);
    expect(conflitsPub({ type: "autre", plateforme: null, debut: "2026-12-01", fin: "2026-12-01" }, existantes)).toEqual([]);
  });
});

describe("montants dans le temps", () => {
  it("prend le dernier montant entre en vigueur", () => {
    const m = [
      { montant: 30, depuis: "2026-12-10" },
      { montant: 20, depuis: null },
    ];
    expect(montantEnVigueur(m, "2026-12-09")).toBe(20);
    expect(montantEnVigueur(m, "2026-12-10")).toBe(30);
    expect(montantEnVigueur([], "2026-12-10")).toBeNull();
  });
});

describe("regrouper et evolution", () => {
  it("additionne par semaine et par mois", () => {
    const r = calculer(
      [jour("2026-11-30", { leads: 1, ca: 100 }), jour("2026-12-01", { leads: 2, ca: 50 })],
      [charge("C", "lead", 10)],
      [],
      "2026-11-30",
      "2026-12-01"
    );
    expect(regrouper(r.parJour, "semaine").map((g) => [g.jour, g.leads, g.profit])).toEqual([["2026-11-30", 3, 120]]);
    expect(regrouper(r.parJour, "mois").map((g) => [g.jour, g.ca, g.charges.C])).toEqual([
      ["2026-11", 100, 10],
      ["2026-12", 50, 20],
    ]);
  });

  it("donne la variation, ou rien sans periode precedente", () => {
    expect(evolution(120, 100)).toBe(20);
    expect(evolution(-50, -100)).toBe(50);
    expect(evolution(10, 0)).toBeNull();
  });
});
