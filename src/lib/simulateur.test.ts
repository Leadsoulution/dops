import { describe, expect, it } from "vitest";
import {
  ETAT_INITIAL, MARCHES, convertir, lireNombre, marchePerso, niveauRoi,
  pointFaible, relireEtat, repartir, scenarioDe, simuler,
} from "./simulateur";

const maroc = MARCHES.find((m) => m.cle === "ma")!;
const liban = MARCHES.find((m) => m.cle === "lb")!;

describe("simuler", () => {
  it("calcule le Maroc avec les valeurs de depart", () => {
    const r = simuler(maroc.vente, maroc.frais);
    expect([r.leads, r.confirmees, r.livrees, r.retournees]).toEqual([100, 60, 36, 24]);
    expect(r.chiffre).toBeCloseTo(10764);
    expect(r.pub).toBeCloseTo(3000);
    expect(r.appels).toBeCloseTo(840);
    expect(r.envois).toBeCloseTo(1260);
    expect(r.preparation).toBeCloseTo(600);
    expect(r.produit).toBeCloseTo(1080);
    expect(r.benefice).toBeCloseTo(3984);
  });

  it("calcule le Liban, commission COD comprise", () => {
    const r = simuler(liban.vente, liban.frais);
    expect(r.cod).toBeCloseTo(53.98, 2);
    expect(r.couts).toBeCloseTo(777.98, 2);
    expect(r.coutLeadMax).toBeCloseTo(6.02, 2);
  });

  it("retrouve les resultats releves sur le site de reference (Maroc, 100 en stock)", () => {
    const r = simuler({ ...maroc.vente, mode: "stock", volume: 100 }, maroc.frais);
    expect(Math.ceil(r.leads - 1e-9)).toBe(278);
    expect(r.couts).toBeCloseTo(18833.33, 2);
    expect(r.benefice).toBeCloseTo(11066.67, 2);
    expect(r.beneficeParLivree).toBeCloseTo(110.67, 2);
    expect(r.roas).toBeCloseTo(3.59, 2);
    expect(r.roi).toBeCloseTo(58.8, 1);
    expect(r.coutLeadMax).toBeCloseTo(69.84, 2);
  });

  it("tient compte d'un frais modifie", () => {
    const r = simuler(maroc.vente, { ...maroc.frais, envoiLivre: 45, envoiRetourne: 10 });
    expect(r.envois).toBeCloseTo(36 * 45 + 24 * 10);
    expect(r.benefice).toBeCloseTo(3984 - 360 - 240);
  });

  it("remonte du stock aux leads necessaires", () => {
    const r = simuler({ ...maroc.vente, mode: "stock", volume: 36 }, maroc.frais);
    expect(r.leads).toBeCloseTo(100);
    expect(r.livrees).toBeCloseTo(36);
  });

  it("au cout par lead maximal, le benefice est nul, TVA comprise", () => {
    const v = { ...maroc.vente, tvaPubPct: 20 };
    const max = simuler(v, maroc.frais).coutLeadMax;
    expect(simuler({ ...v, coutLead: max }, maroc.frais).benefice).toBeCloseTo(0);
  });

  it("ne divise jamais par zero", () => {
    for (const mode of ["leads", "stock"] as const) {
      const r = simuler({ ...maroc.vente, mode, confirmationPct: 0 }, maroc.frais);
      expect(Object.values(r).every(Number.isFinite)).toBe(true);
    }
  });
});

describe("le verdict", () => {
  it("change aux seuils 0, 15 et 40", () => {
    expect([-0.1, 0, 14.9, 14.96, 39.9, 40].map(niveauRoi)).toEqual([
      "perte", "faible", "faible", "saine", "saine", "excellente",
    ]);
  });
  it("designe le levier qui rapporte le plus", () => {
    expect(pointFaible({ ...maroc.vente, livraisonPct: 20 }, maroc.frais)).toBe("livraison");
    expect(pointFaible({ ...maroc.vente, volume: 0 }, maroc.frais)).toBeNull();
  });
});

it("convertit entre devises et revient au meme montant", () => {
  const taux = { USD: 1, MAD: 10, SAR: 3.75 };
  expect(convertir(35, "MAD", "USD", taux)).toBeCloseTo(3.5);
  expect(convertir(convertir(35, "MAD", "USD", taux), "USD", "MAD", taux)).toBeCloseTo(35);
});

it("lit un nombre avec virgule, et jamais un negatif", () => {
  expect(["12,5", "12.5", "", "abc", "-4"].map(lireNombre)).toEqual([12.5, 12.5, 0, 0, 0]);
});

describe("ce que le navigateur a garde", () => {
  it("revient aux valeurs de depart si le contenu est abime", () => {
    expect(relireEtat(null)).toEqual(ETAT_INITIAL);
    expect(relireEtat("{oups")).toEqual(ETAT_INITIAL);
    expect(relireEtat('{"marche":"xx","scenarios":[]}')).toEqual(ETAT_INITIAL);
  });
  it("garde les frais modifies et ecarte les valeurs douteuses", () => {
    const e = relireEtat(
      JSON.stringify({ marche: "lb", scenarios: { lb: { frais: { envoiLivre: 12, codPct: "x" } } } })
    );
    const s = scenarioDe(e, liban);
    expect(e.marche).toBe("lb");
    expect(s.frais).toEqual({ ...liban.frais, envoiLivre: 12 });
    expect(s.vente).toEqual(liban.vente);
  });
  it("retrouve le marche personnalise", () => {
    const perso = { nom: "Emirats", devise: "AED", taux: 3.67 };
    const e = relireEtat(JSON.stringify({ marche: "perso", perso, scenarios: {} }));
    expect(e.marche).toBe("perso");
    expect(scenarioDe(e, marchePerso(perso)).frais.envoiLivre).toBe(0);
  });
});

it("partage les traits de l'anneau sans en perdre", () => {
  const t = repartir([3000, 1, 0, 600, 0, 1080], 100);
  expect(t).toHaveLength(100);
  expect(t.filter((i) => i === 1)).toHaveLength(1);
  expect(t).not.toContain(2);
  expect(repartir([0, 0], 100)).toEqual([]);
});
