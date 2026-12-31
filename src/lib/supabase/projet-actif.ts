import "server-only";
import { cookies } from "next/headers";
import { getSessionProfile } from "./auth";
import { porteeCourante, type Portee } from "./portee";
import { listerProjetsCaches } from "./projets";
import { COOKIE_PROJET, projetsCouverts, TOUS_LES_PROJETS, voitLesProjets } from "@/lib/projets";

/**
 * Le projet choisi a l'entree dans l'application.
 *
 * Il vit dans un cookie de session : choisi a la connexion, il dure
 * jusqu'a la fermeture du navigateur ou la deconnexion. Ce n'est
 * qu'un filtre d'affichage — les droits restent ceux de `portee.ts`.
 * Une agente qui ecrirait dans ce cookie un projet qui n'est pas le
 * sien ne verrait rien de plus : le filtre ne fait que retrancher.
 */

/**
 * L'identifiant du projet choisi, ou `null` pour tous les projets. Le
 * projet central vaut "tous" : il regroupe les commandes de chacun.
 */
export async function projetChoisi(): Promise<string | null> {
  const valeur = (await cookies()).get(COOKIE_PROJET)?.value;
  if (!valeur || valeur === TOUS_LES_PROJETS) return null;
  // Une agente ne choisit pas de projet : un choix reste d'une ancienne
  // session ne doit pas lui cacher une partie de ses commandes.
  if (!voitLesProjets(await getSessionProfile().catch(() => null))) return null;
  const projets = await listerProjetsCaches().catch(() => []);
  return projets.find((p) => p.id === valeur)?.central ? null : valeur;
}

/** Le projet ouvert tel que choisi, central compris (pour l'afficher). */
export async function projetOuvert(): Promise<string | null> {
  const valeur = (await cookies()).get(COOKIE_PROJET)?.value;
  return !valeur || valeur === TOUS_LES_PROJETS ? null : valeur;
}

/**
 * La portee de la personne, resserree sur le projet choisi. Pour lire
 * des listes ; pour autoriser une ecriture, c'est `porteeCourante`.
 */
export async function porteeActive(): Promise<Portee> {
  const [portee, choix] = await Promise.all([porteeCourante(), projetChoisi()]);
  if (!choix) return portee;
  if (portee === null) return { agents: null, projets: [choix] };
  return { ...portee, projets: portee.projets.filter((p) => p === choix) };
}

/**
 * Les projets dont on affiche les chiffres (Dashboard, Finance,
 * Produits), ou `null` pour tous. Ne tient pas compte du groupe de
 * travail : ces pages ne sont pas cloisonnees par agente.
 */
export async function projetsAffiches(): Promise<string[] | null> {
  const [profile, choix] = await Promise.all([getSessionProfile().catch(() => null), projetChoisi()]);
  if (!profile || profile.role === "Admin") return choix ? [choix] : null;
  const siens = projetsCouverts(profile.projets ?? [], await listerProjetsCaches().catch(() => []));
  return choix ? siens.filter((p) => p === choix) : siens;
}
