import "server-only";
import { getSessionProfile } from "./auth";
import { getConfigAssignationCachee } from "./assignation";
import { groupeDe } from "@/lib/assignment/config";
import { listerProjetsCaches } from "./projets";
import { projetsCouverts } from "@/lib/projets";

/**
 * Ce qu'une personne a le droit de voir des commandes.
 *
 * La cloison ne separe pas les agentes une a une mais **par groupe de
 * travail** : celles qui se partagent une meme periode se partagent
 * aussi la vue. Deux agentes sur le meme mois doivent pouvoir se
 * relayer — l'une prend le rappel de midi, l'autre celui du soir — et
 * une separation stricte en aurait fait deux files etanches.
 *
 * Ce qui compte n'est donc pas "a qui la commande est attribuee" mais
 * "cette agente travaille-t-elle sur cette periode". Les commandes de
 * novembre sont lisibles par les quatre agentes de novembre ; celles
 * de decembre, par la seule equipe de decembre. Un administrateur
 * voit tout, et les comptes designes comme tels aussi.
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
export type Portee = {
  /**
   * Les agentes dont la personne partage les commandes (son groupe).
   * `null` : toutes, pour un compte regle pour tout voir — qui reste
   * tenu a ses projets.
   */
  agents: string[] | null;
  /**
   * Les projets de la personne. Une commande d'un autre projet lui
   * reste invisible, meme attribuee a son groupe.
   */
  projets: string[];
} | null;

/**
 * Pose la portee sur une requete de la table des commandes.
 *
 * Une liste vide ne laisse rien passer : `in` sur rien ne renvoie
 * aucune ligne, ce qui est le sens voulu pour une agente sans projet.
 */
export function restreindre<Q extends { in(colonne: string, valeurs: readonly string[]): Q }>(
  requete: Q,
  portee: Portee
): Q {
  if (portee === null) return requete;
  const parProjet = requete.in("project_id", portee.projets);
  return portee.agents === null ? parProjet : parProjet.in("assigned_to", portee.agents);
}

/**
 * La cloison est-elle en service ?
 *
 * Elle est restee eteinte tant que les commandes n'etaient attribuees
 * a personne : l'allumer alors aurait donne une liste vide a chaque
 * agente, et lui aurait refuse toute modification. Le stock existant
 * a ete reparti depuis — les regles d'attribution de l'ecran de
 * confirmation s'en chargent desormais a l'arrivee.
 *
 * Ce temoin reste la pour pouvoir tout rouvrir d'un mot le jour ou il
 * le faudrait, sans defaire les affectations.
 */
const CLOISON_ACTIVE = true;

/** La portee de la personne connectee, ou `null` si elle voit tout. */
export async function porteeCourante(): Promise<Portee> {
  if (!CLOISON_ACTIVE) return null;
  const profile = await getSessionProfile().catch(() => null);
  if (!profile) return null;
  if (profile.role === "Admin") return null;

  // Le reglage d'attribution dit qui travaille avec qui. Illisible, on
  // se rabat sur la personne seule : mieux vaut une liste trop courte
  // qu'une cloison grande ouverte.
  const config = await getConfigAssignationCachee().catch(() => null);
  const agents = config ? groupeDe(config, profile.name) : [profile.name];
  // Affectee au projet central, elle voit les commandes de tous les projets.
  const projets = await listerProjetsCaches().catch(() => []);
  return { agents, projets: projetsCouverts(profile.projets ?? [], projets) };
}

/**
 * Cette commande entre-t-elle dans la portee ?
 *
 * Sert aux routes qui agissent sur une seule commande : il ne suffit
 * pas de cacher ce qu'on n'a pas le droit de voir, il faut aussi
 * refuser d'y toucher quand l'identifiant est devine ou recopie.
 */
export function dansLaPortee(
  lead: { assignedTo?: string | null; projetId?: string | null },
  portee: Portee
): boolean {
  if (portee === null) return true;
  if (!portee.projets.includes(lead.projetId ?? "")) return false;
  return portee.agents === null || portee.agents.includes((lead.assignedTo ?? "").trim());
}
