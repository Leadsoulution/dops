import "server-only";
import { getSessionProfile } from "./auth";

/**
 * Ce qu'une personne a le droit de voir des commandes.
 *
 * Une agente de confirmation ne voit que les commandes qui lui sont
 * affectees : deux agentes qui travaillent le meme fichier s'appellent
 * les memes clients, et la premiere qui raccroche fait perdre son
 * temps a l'autre. Un administrateur voit tout.
 *
 * La regle est appliquee **cote serveur**, dans la requete elle-meme.
 * Filtrer a l'affichage ne protege de rien : la liste complete serait
 * quand meme partie dans le navigateur, et il suffirait d'ouvrir
 * l'adresse de l'API pour la lire.
 *
 * `null` veut dire "aucune restriction". C'est volontairement la meme
 * valeur que pour les traitements internes — import de la boutique,
 * synchronisation des transporteurs, miroir de la feuille — qui
 * travaillent sur toutes les commandes et n'ont pas de session.
 */
export type Portee = string | null;

/** La portee de la personne connectee, ou `null` si elle voit tout. */
export async function porteeCourante(): Promise<Portee> {
  const profile = await getSessionProfile().catch(() => null);
  if (!profile) return null;
  return profile.role === "Admin" ? null : profile.name;
}

/**
 * Cette commande entre-t-elle dans la portee ?
 *
 * Sert aux routes qui agissent sur une seule commande : il ne suffit
 * pas de cacher ce qu'on n'a pas le droit de voir, il faut aussi
 * refuser d'y toucher quand l'identifiant est devine ou recopie.
 */
export function dansLaPortee(
  lead: { assignedTo?: string | null },
  portee: Portee
): boolean {
  if (portee === null) return true;
  return (lead.assignedTo ?? "") === portee;
}
