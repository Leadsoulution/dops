import { describe, it, expect } from "vitest";
import { toRow } from "./leads";

/**
 * La distinction entre "ne touche pas" et "efface" a la traduction vers
 * la base. Une commande partie apres un refus gardait a l'ecran le
 * message expliquant pourquoi elle n'etait pas partie.
 */
describe("toRow", () => {
  it("laisse intact un champ absent", () => {
    expect(toRow({ client: "Hind" })).not.toHaveProperty("tracking_error");
  });

  it("efface l'erreur quand elle vaut null", () => {
    expect(toRow({ trackingError: null })).toEqual({ tracking_error: null });
  });

  it("enregistre une nouvelle erreur", () => {
    expect(toRow({ trackingError: "Ville inconnue" })).toEqual({
      tracking_error: "Ville inconnue",
    });
  });

  it("enregistre la source d'une commande saisie a la main", () => {
    expect(toRow({ utmSource: "tiktok" })).toEqual({ utm_source: "tiktok" });
  });

  it("garde tout le lien publicitaire d'une page faite main", () => {
    expect(
      toRow({ utmSource: "facebook", utmMedium: "paid", utmCampaign: "120200", utmContent: "120201" })
    ).toEqual({ utm_source: "facebook", utm_medium: "paid", utm_campaign: "120200", utm_content: "120201" });
    expect(toRow({ client: "Hind" })).not.toHaveProperty("utm_campaign");
  });

  it("n'inscrit pas une source vide", () => {
    // "Aucune" ne doit pas devenir une plateforme inconnue dans la
    // colonne : la case reste vide, ce qui se voit et se corrige.
    expect(toRow({ utmSource: "" })).toEqual({ utm_source: null });
    expect(toRow({ client: "Hind" })).not.toHaveProperty("utm_source");
  });

  it("enregistre la reponse du suivi de livraison", () => {
    expect(
      toRow({
        followupInterest: "pas_interesse",
        followupBy: "Ghizlan",
        followupAt: "2026-12-04T09:30:00.000Z",
      })
    ).toEqual({
      followup_interest: "pas_interesse",
      followup_by: "Ghizlan",
      followup_at: "2026-12-04T09:30:00.000Z",
    });
  });

  it("efface la reponse du suivi quand elle vaut null", () => {
    // Un clic de travers doit pouvoir se defaire : sans cela, la ligne
    // resterait coloree pour toute l'equipe.
    expect(
      toRow({ followupInterest: null, followupBy: null, followupAt: null })
    ).toEqual({
      followup_interest: null,
      followup_by: null,
      followup_at: null,
    });
  });

  it("ne touche pas au suivi quand on modifie autre chose", () => {
    expect(toRow({ ville: "Meknes" })).not.toHaveProperty("followup_interest");
  });

  it("efface l'erreur en meme temps qu'il pose le colis", () => {
    // Ce que renvoie un envoi reussi : les deux champs partent ensemble.
    expect(
      toRow({ trackingNumber: "F-CSA123", trackingError: null })
    ).toEqual({ tracking_number: "F-CSA123", tracking_error: null });
  });
});
