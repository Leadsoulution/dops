import type { Lead } from "@/components/dashboard/leads-data";

/**
 * Suivi de livraison : la reponse du client rappele apres un echec.
 *
 * Les fonds sont les deux couleurs choisies, a la valeur exacte. Ils
 * sont poses en style en ligne et non par une classe Tailwind : la
 * ligne du tableau porte deja `hover:bg-gray-50/60`, et une classe de
 * fond perdrait contre le survol. Un style en ligne gagne contre toute
 * classe, survol compris, donc la couleur tient quand la souris passe.
 *
 * Les boutons, eux, reprennent les classes des boutons d'appel
 * existants : ce sont les memes gestes, ils n'ont pas a inventer une
 * autre palette. Chacun porte la couleur de son libelle, pour qu'il
 * reste lisible sur son fond.
 *
 * Tout vit ici plutot que dans chaque ecran parce que la liste s'en
 * sert deux fois — tableau sur ordinateur, carte sur telephone — et
 * que deux copies finiraient par diverger.
 */
export type ReponseSuivi =
  | "interesse"
  | "pas_interesse"
  | "plus_1_jour"
  | "plus_2_jours"
  | "plus_3_jours";

export const SUIVI: Record<
  ReponseSuivi,
  { libelle: string; fond: string; bouton: string }
> = {
  interesse: {
    libelle: "Interesse",
    fond: "#C4F5C8",
    bouton: "bg-emerald-700 text-white hover:bg-emerald-800",
  },
  pas_interesse: {
    libelle: "Pas interesse",
    // Rouge capucine, eclairci pour que la date et la ville restent
    // lisibles par-dessus : a pleine saturation leur contraste tombait
    // a 1,6, c'est-a-dire a rien.
    fond: "#FFCFCA",
    bouton: "bg-red-600 text-white hover:bg-red-700",
  },
  /*
   * +1, +2 et +3 jours : le client veut sa commande, mais plus tard.
   * Les boutons portent les trois jaunes choisis (Topaze, Safran, Or),
   * du plus clair au plus franc ; les lignes, une version eclaircie
   * de chacun pour que le texte reste lisible par-dessus.
   */
  plus_1_jour: {
    libelle: "+1 jour",
    fond: "#FDF8D2",
    bouton: "bg-[#FAEA73] text-gray-900 hover:brightness-95",
  },
  plus_2_jours: {
    libelle: "+2 jours",
    fond: "#FBE6A4",
    bouton: "bg-[#F4C430] text-gray-900 hover:brightness-95",
  },
  plus_3_jours: {
    // Le client veut sa commande, mais pas avant trois jours ou plus :
    // la ligne passe en jaune pour qu'on sache qu'il faudra le relivrer
    // plus tard, et non tout de suite.
    libelle: "+3 jours",
    fond: "#FFF1A8",
    // Libelle sombre : du blanc sur du jaune tombe sous 2 de contraste.
    bouton: "bg-[#FFD700] text-gray-900 hover:brightness-95",
  },
};

export const REPONSES_SUIVI = Object.keys(SUIVI) as ReponseSuivi[];

/** La reponse posee sur cette commande, ou rien si personne n'a appele. */
export function reponseSuivi(lead: Pick<Lead, "followupInterest">) {
  const valeur = lead.followupInterest;
  if (valeur && (REPONSES_SUIVI as string[]).includes(valeur))
    return valeur as ReponseSuivi;
  // Une valeur inattendue venue de la base ne colore rien plutot que
  // de faire planter la liste entiere.
  return null;
}

/**
 * La reponse a enregistrer quand on appuie sur un bouton.
 *
 * Appuyer sur celui qui est deja choisi la retire : c'est le meme
 * geste qui pose et qui defait. Sans cela, un clic de travers laissait
 * la ligne coloree pour toute l'equipe, et faisait croire que le
 * client avait ete appele.
 */
export function basculer(
  posee: ReponseSuivi | null,
  appuye: ReponseSuivi
): ReponseSuivi | null {
  return posee === appuye ? null : appuye;
}

/**
 * La couleur de fond de la ligne, ou `undefined` pour la laisser
 * blanche. A passer telle quelle a l'attribut `style`.
 */
export function fondSuivi(
  lead: Pick<Lead, "followupInterest">
): string | undefined {
  const reponse = reponseSuivi(lead);
  return reponse ? SUIVI[reponse].fond : undefined;
}

/**
 * Complete un changement de reponse avec son auteur et son heure.
 *
 * L'auteur vient du serveur et jamais du navigateur : c'est sur lui
 * que l'equipe s'appuie pour savoir qui a deja appele, et un nom
 * envoye par le client serait un nom que n'importe qui peut choisir.
 *
 * Effacer la reponse efface aussi l'auteur et l'heure — sans reponse
 * il n'y a personne a crediter — mais garde la note : ce que le client
 * a dit reste vrai meme si l'agent s'est trompe de bouton.
 */
export function horodaterSuivi<T extends Record<string, unknown>>(
  changes: T,
  auteur: string,
  maintenant: Date = new Date()
): T {
  if (!("followupInterest" in changes)) return changes;
  const pose = changes.followupInterest != null;
  return {
    ...changes,
    followupBy: pose ? auteur : null,
    followupAt: pose ? maintenant.toISOString() : null,
  };
}

/**
 * Les statuts de livraison qui appellent un coup de fil.
 *
 * Le filtre se fait sur le code du transporteur et non sur le libelle
 * affiche : la base contient "Retourne", "Retourné" et "En cours de
 * retour" pour un seul et meme RETURNED, et un filtre par libelle en
 * oublierait les deux tiers.
 *
 * Sont dedans tous les cas ou la livraison a echoue ou s'est arretee a
 * cause du client. Restent dehors les colis qui avancent normalement
 * (en transit, ramasse, en cours de livraison), ceux qui sont livres,
 * et les livraisons programmees : elles ont deja leur rendez-vous.
 *
 * TSUIVI n'y est pas non plus, bien qu'il couvre "Incident" : le meme
 * code sert a "En transit" et a "Arrive au centre de tri", qui ne
 * demandent rien. Mieux vaut un incident oublie qu'une file noyee.
 */
export const CODES_A_SUIVRE = new Set([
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
  "POSTPONED",
]);

/**
 * Cette commande attend-elle un appel de suivi ?
 *
 * "Pas interesse" et "+3 jours" en sortent : le client a repondu, il
 * n'y a plus d'appel a passer maintenant. "Interesse" y reste, puisque
 * le colis est a relivrer. La fiche reste ouverte apres le clic : on
 * peut encore y retirer une reponse posee de travers.
 */
export function aBesoinDeSuivi(
  lead: Pick<Lead, "deliveryStatusCode" | "followupInterest">
): boolean {
  const reponse = reponseSuivi(lead);
  // +1 et +2 jours restent dans la file : le rappel est pour bientot.
  if (reponse === "pas_interesse" || reponse === "plus_3_jours") return false;
  return CODES_A_SUIVRE.has(lead.deliveryStatusCode ?? "");
}
