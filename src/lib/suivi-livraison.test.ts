import { describe, expect, it } from "vitest";
import {
  CODES_A_SUIVRE,
  REPONSES_SUIVI,
  SUIVI,
  aBesoinDeSuivi,
  basculer,
  fondSuivi,
  horodaterSuivi,
  reponseSuivi,
  type ReponseSuivi,
} from "./suivi-livraison";

/**
 * Les deux couleurs sont celles demandees, au code pres : les changer
 * casserait la lecture d'un coup d'oeil que toute l'equipe partage.
 */
describe("couleurs du suivi", () => {
  it("colore une commande interessee en vert", () => {
    expect(fondSuivi({ followupInterest: "interesse" })).toBe("#C4F5C8");
  });

  it("colore une commande pas interessee en rouge capucine clair", () => {
    expect(fondSuivi({ followupInterest: "pas_interesse" })).toBe("#FFCFCA");
  });

  it("laisse blanche une commande que personne n'a rappelee", () => {
    expect(fondSuivi({})).toBeUndefined();
    expect(fondSuivi({ followupInterest: null })).toBeUndefined();
  });

  it("ignore une valeur inconnue plutot que de casser la liste", () => {
    // La base est aussi ecrite par des scripts : une troisieme valeur
    // ne doit pas faire tomber l'ecran entier.
    const douteux = { followupInterest: "peut-etre" } as never;
    expect(reponseSuivi(douteux)).toBeNull();
    expect(fondSuivi(douteux)).toBeUndefined();
  });

  it("colore une commande a relivrer dans plus de 3 jours en jaune", () => {
    expect(fondSuivi({ followupInterest: "plus_3_jours" })).toBe("#FFF1A8");
  });

  it("colore +1 et +2 jours de leur propre jaune", () => {
    expect(fondSuivi({ followupInterest: "plus_1_jour" })).toBe("#FDF8D2");
    expect(fondSuivi({ followupInterest: "plus_2_jours" })).toBe("#FBE6A4");
  });

  it("n'expose que les cinq reponses", () => {
    expect(REPONSES_SUIVI).toEqual([
      "interesse",
      "pas_interesse",
      "plus_1_jour",
      "plus_2_jours",
      "plus_3_jours",
    ]);
    expect(SUIVI.plus_1_jour.libelle).toBe("+1 jour");
    expect(SUIVI.plus_2_jours.libelle).toBe("+2 jours");
    expect(SUIVI.plus_3_jours.libelle).toBe("+3 jours");
    expect(SUIVI.interesse.libelle).toBe("Interesse");
    expect(SUIVI.pas_interesse.libelle).toBe("Pas interesse");
  });
});

/**
 * Qui a appele, et quand. C'est la moitie de l'interet du suivi : sans
 * nom fiable, un agent ne sait pas s'il doit refaire l'appel.
 */
describe("horodaterSuivi", () => {
  const quand = new Date("2026-12-04T09:30:00.000Z");

  it("inscrit l'auteur et l'heure quand une reponse est posee", () => {
    expect(
      horodaterSuivi({ followupInterest: "interesse" }, "Ghizlan", quand)
    ).toEqual({
      followupInterest: "interesse",
      followupBy: "Ghizlan",
      followupAt: "2026-12-04T09:30:00.000Z",
    });
  });

  it("efface l'auteur et l'heure quand la reponse est retiree", () => {
    expect(
      horodaterSuivi({ followupInterest: null }, "Ghizlan", quand)
    ).toEqual({
      followupInterest: null,
      followupBy: null,
      followupAt: null,
    });
  });

  it("garde la note du suivi quand la reponse est retiree", () => {
    // Ce que le client a dit reste vrai meme si l'agent s'est trompe
    // de bouton : seule la reponse s'efface.
    const sortie = horodaterSuivi(
      { followupInterest: null, followupNote: "il part en voyage" },
      "Sanaa",
      quand
    );
    expect(sortie.followupNote).toBe("il part en voyage");
  });

  it("ne touche a rien quand le changement ne concerne pas le suivi", () => {
    // Sans cette garde, enregistrer une ville reecrirait l'auteur du
    // suivi a chaque fois, et effacerait le nom de qui a appele.
    const changes = { ville: "Meknes" };
    expect(horodaterSuivi(changes, "Sanaa", quand)).toBe(changes);
  });

  it("n'ecrase pas l'auteur quand seule la note du suivi change", () => {
    const changes = { followupNote: "rappeler lundi" };
    expect(horodaterSuivi(changes, "Sanaa", quand)).toEqual(changes);
  });
});

/**
 * Le bouton deja choisi retire la reponse. Sans cela, un clic de
 * travers restait affiche pour toute l'equipe et laissait croire que
 * le client avait ete appele.
 */
describe("basculer", () => {
  it("pose la reponse quand rien n'est choisi", () => {
    expect(basculer(null, "interesse")).toBe("interesse");
    expect(basculer(null, "pas_interesse")).toBe("pas_interesse");
  });

  it("retire la reponse quand on reappuie sur le meme bouton", () => {
    expect(basculer("interesse", "interesse")).toBeNull();
    expect(basculer("pas_interesse", "pas_interesse")).toBeNull();
  });

  it("remplace la reponse quand on appuie sur l'autre bouton", () => {
    // Se tromper de bouton ne doit pas obliger a l'effacer d'abord.
    expect(basculer("interesse", "pas_interesse")).toBe("pas_interesse");
    expect(basculer("pas_interesse", "interesse")).toBe("interesse");
  });
});

/**
 * Quelles commandes le bouton "A suivre" ramene.
 *
 * Le tri se fait sur le code du transporteur, jamais sur le libelle :
 * la base porte "Retourne", "Retourné" et "En cours de retour" pour un
 * seul et meme RETURNED.
 */
describe("aBesoinDeSuivi", () => {
  const codes = (...liste: string[]) =>
    liste.map((c) => aBesoinDeSuivi({ deliveryStatusCode: c }));

  it("retient les livraisons bloquees par le client", () => {
    expect(
      codes(
        "NO_ANSWER",
        "UNREACHABLE",
        "UNREACHABLE_TEAM",
        "VOICEMAIL_TEAM",
        "REFUSE",
        "CANCELED",
        "CANCELED_TEAM",
        "OUT_OF_AREA",
        "RETURNED",
        "RELAUNCH",
        "POSTPONED"
      )
    ).toEqual(Array(11).fill(true));
  });

  it("laisse dehors les colis qui avancent normalement", () => {
    // Un colis en transit n'attend personne : le mettre dans la file
    // noierait les quelques-uns qui attendent vraiment un appel.
    expect(
      codes(
        "DELIVERED",
        "DISTRIBUTION",
        "TSUIVI",
        "PROGRAMMED",
        "NEW_PARCEL",
        "WAITING_PICKUP",
        "SENT"
      )
    ).toEqual(Array(7).fill(false));
  });

  it("laisse dehors une commande qui n'est pas encore partie", () => {
    expect(aBesoinDeSuivi({})).toBe(false);
    expect(aBesoinDeSuivi({ deliveryStatusCode: undefined })).toBe(false);
  });

  it("sort les commandes pas interessees ou a relivrer dans 3 jours", () => {
    const avec = (followupInterest: ReponseSuivi | null) =>
      aBesoinDeSuivi({ deliveryStatusCode: "RETURNED", followupInterest });
    expect(avec("pas_interesse")).toBe(false);
    expect(avec("plus_3_jours")).toBe(false);
    expect(avec("plus_1_jour")).toBe(false);
    expect(avec("plus_2_jours")).toBe(false);
    expect(avec("interesse")).toBe(true);
    expect(avec(null)).toBe(true);
  });

  it("ne retient aucun code inconnu par accident", () => {
    expect(CODES_A_SUIVRE.has("LIVRE")).toBe(false);
    expect(aBesoinDeSuivi({ deliveryStatusCode: "" })).toBe(false);
  });
});
