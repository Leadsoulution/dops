import type { DeliveryStats } from "@/components/dashboard/confirmation-data";

/**
 * Les regles de comptage de la partie Confirmation.
 *
 * Elles vivaient dans `supabase/agent-stats.ts`. Elles en sont sorties,
 * telles quelles, pour que la page Finance compte avec exactement les
 * memes definitions : deux pages qui recopient chacune la regle d'une
 * commande confirmee finissent par ne plus annoncer le meme chiffre.
 *
 * Module pur, sans acces a la base.
 */

/** Statuts qui valent confirmation, comme l'onglet "Confirmes". */
export const CONFIRMED = new Set(["Confirme", "EXPIDER"]);

/**
 * Statuts qui n'ont jamais represente une vente possible.
 *
 * Un faux numero, une personne qui n'a rien commande, un doublon : il
 * n'y avait rien a confirmer. Les laisser au denominateur faisait
 * baisser le taux de confirmation a cause de lignes dont aucun appel
 * n'aurait pu rien tirer, et punissait une equipe pour la qualite du
 * trafic publicitaire.
 *
 * Elles sortent des deux taux de confirmation, numerateur comme
 * denominateur. Elles restent visibles partout ailleurs : elles ont
 * bien ete traitees, et ce travail-la compte.
 */
export const NOT_A_PROSPECT = new Set(["Faux numero", "Non commandee", "En double"]);

/** Code transporteur d'un colis remis au client. */
export const DELIVERED = "DELIVERED";

/**
 * Codes qui disent qu'un colis ne sera pas remis : retour, refus,
 * annulation, hors zone. Tout autre code est une livraison en cours.
 */
export const FAILED = new Set(["RETURNED", "REFUSE", "CANCELED", "OUT_OF_AREA"]);

export type ColisLu = {
  tracking_number: string | null;
  delivery_status_code: string | null;
};

/** Ou en est le colis d'une commande. */
export function devenirColis(
  lead: ColisLu
): "non_expedie" | "livre" | "retour" | "en_route" {
  // Sans numero de suivi, la commande n'est jamais partie.
  if (!lead.tracking_number) return "non_expedie";
  const code = lead.delivery_status_code ?? "";
  if (code === DELIVERED) return "livre";
  if (FAILED.has(code)) return "retour";
  return "en_route";
}

/**
 * Devenir des commandes confirmees, une fois chez le transporteur.
 *
 * On part des commandes confirmees et d'elles seules : une commande
 * jamais confirmee n'avait pas a etre livree, la compter ferait passer
 * un travail de confirmation pour un echec de livraison.
 *
 * Toutes les confirmees, en revanche, sans regarder qui a pose le
 * statut. Le chiffre etait auparavant restreint aux confirmations
 * creditees a un agent : il annoncait 91 livraisons quand le
 * transporteur en avait remis 149, parce que 112 commandes confirmees
 * par un administrateur, sur des commandes qu'aucun agent n'avait
 * touchees, sortaient du calcul. Qu'un colis arrive ou non ne depend
 * pas de qui a tape "Confirme".
 */
export function deliveryOf(
  confirmedIds: Iterable<string>,
  leads: Map<string, ColisLu>
): DeliveryStats {
  let shipped = 0;
  let delivered = 0;
  let returned = 0;
  let notShipped = 0;

  for (const id of confirmedIds) {
    const lead = leads.get(id);
    if (!lead) continue;
    const devenir = devenirColis(lead);
    if (devenir === "non_expedie") {
      notShipped += 1;
      continue;
    }
    shipped += 1;
    if (devenir === "livre") delivered += 1;
    else if (devenir === "retour") returned += 1;
  }

  // Un colis livre ou retourne a fini sa course ; celui qui roule
  // encore peut faire les deux et n'a rien a dire d'un taux.
  const settled = delivered + returned;

  return {
    shipped,
    delivered,
    returned,
    inTransit: shipped - delivered - returned,
    notShipped,
    rate: shipped > 0 ? Math.round((delivered / shipped) * 100) : 0,
    settled,
    rateFinal: settled > 0 ? Math.round((delivered / settled) * 100) : 0,
  };
}
