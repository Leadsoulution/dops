/**
 * Les projets, cote interface comme cote serveur : rien ici ne lit la
 * base.
 */

export type Projet = {
  id: string;
  nom: string;
  couleur: string;
  actif: boolean;
  /** L'adresse du logo, ou `null` : on affiche alors l'initiale dans la couleur. */
  logo?: string | null;
  /**
   * Le projet central regroupe les commandes de tous les projets :
   * l'ouvrir, ou y etre affectee, montre aussi celles des autres.
   */
  central?: boolean;
};

/** L'initiale affichee a la place d'un logo absent. */
export function initialeProjet(nom: string): string {
  return (nom.trim()[0] ?? "?").toUpperCase();
}

/** Les couleurs proposees a la creation d'un projet. */
export const COULEURS_PROJET = [
  "#2563eb",
  "#16a34a",
  "#9333ea",
  "#ea580c",
  "#db2777",
  "#0891b2",
  "#ca8a04",
  "#475569",
];

export function estCouleur(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
}

/**
 * Le projet qu'une source attribue a sa commande, ou `undefined` si la
 * source n'est rattachee a aucun projet qui existe encore. La base
 * pose alors le projet par defaut.
 */
export function projetDeLaSource(projetId: unknown, projets: { id: string }[]): string | undefined {
  return typeof projetId === "string" && projets.some((p) => p.id === projetId) ? projetId : undefined;
}

/**
 * Le projet que prend une commande arrivee sans : le premier projet
 * actif, comme le fait la base (`leads_projet_par_defaut`).
 */
export function projetParDefaut(projets: Projet[]): string | undefined {
  return (projets.find((p) => p.actif) ?? projets[0])?.id;
}

/** Le cookie du projet choisi a l'entree, et sa valeur "tous les projets". */
export const COOKIE_PROJET = "dops_projet";
export const TOUS_LES_PROJETS = "tous";

/**
 * Les projets que couvrent ces projets : eux-memes, et tous les
 * projets des qu'ils comptent le projet central.
 */
export function projetsCouverts(ids: string[], projets: Projet[]): string[] {
  const central = projets.find((p) => p.central);
  if (central && ids.includes(central.id)) return projets.map((p) => p.id);
  return ids;
}
