import { describe, expect, it } from "vitest";
import { chiffresReels, relireFrais, FRAIS_DEPART } from "./reel";
import { compter, simuler } from "@/lib/simulateur";

const ligne = (o: Partial<Parameters<typeof chiffresReels>[0][number]>) => ({
  status: "Nouveau",
  amount: "200 MAD",
  tracking_number: null,
  delivery_status_code: null,
  ...o,
});

describe("chiffresReels", () => {
  it("compte leads, confirmees, livrees, retours et colis en route", () => {
    const c = chiffresReels(
      [
        ligne({}),
        ligne({ status: "Faux numero" }),
        ligne({ status: "Confirme" }),
        ligne({ status: "Confirme", tracking_number: "T1", delivery_status_code: "DELIVERED", amount: "199 MAD" }),
        // Parti chez le transporteur : confirme, meme si le statut a change.
        ligne({ status: "Rappel", tracking_number: "T2", delivery_status_code: "DELIVERED", amount: "250 MAD" }),
        ligne({ status: "Confirme", tracking_number: "T3", delivery_status_code: "RETURNED" }),
        ligne({ status: "Confirme", tracking_number: "T4", delivery_status_code: "TSUIVI" }),
      ],
      1234.567
    );
    expect(c).toEqual({
      leads: 6,
      confirmees: 5,
      livrees: 2,
      retournees: 1,
      enRoute: 1,
      chiffre: 449,
      pub: 1234.57,
    });
  });

  it("applique les memes formules que le Simulator", () => {
    const v = {
      confirmationPct: 50, livraisonPct: 50, coutProduit: 30, coutLead: 10,
      tvaPubPct: 20, prixVente: 300, mode: "leads" as const, volume: 100,
    };
    const f = { ...FRAIS_DEPART, appelLead: 2, envoiRetourne: 5, codPct: 3 };
    const simule = simuler(v, f);
    const reel = compter(
      { leads: 100, confirmees: 50, livrees: 25, retournees: 25, chiffre: 7500, pubHt: 1000 },
      v,
      f
    );
    expect(reel).toEqual(simule);
  });
});

describe("relireFrais", () => {
  it("garde les nombres valides et reprend le depart pour le reste", () => {
    expect(relireFrais({ envoiLivre: 30, codPct: -1, appelLead: "x" })).toEqual({
      ...FRAIS_DEPART,
      envoiLivre: 30,
    });
    expect(relireFrais(null)).toEqual(FRAIS_DEPART);
  });
});
