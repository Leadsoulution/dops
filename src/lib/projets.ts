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
  /**
   * Le WhatsApp qui ecrit aux clients du projet. Un lien ne choisit pas
   * le numero qui envoie, seulement l'application : sur Android,
   * WhatsApp et WhatsApp Business ont chacune le leur.
   */
  whatsappApp?: WhatsappApp;
  /** Le numero de ce WhatsApp, rappele a l'agente. */
  whatsappNumero?: string | null;
};

export type WhatsappApp = "whatsapp" | "business";

export const NOMS_WHATSAPP: Record<WhatsappApp, string> = {
  whatsapp: "WhatsApp",
  business: "WhatsApp Business",
};

export function estWhatsappApp(v: unknown): v is WhatsappApp {
  return v === "whatsapp" || v === "business";
}

/** L'application WhatsApp du projet de cette commande. */
export function whatsappDuProjet(
  projetId: string | null | undefined,
  projets: Projet[]
): WhatsappApp {
  return projets.find((p) => p.id === projetId)?.whatsappApp ?? "whatsapp";
}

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
 * Un changement de projet programme pour une source : ses commandes
 * passees a partir de ce jour (AAAA-MM-JJ) entrent dans ce projet.
 */
export type Bascule = { projetId: string; depuis: string };

export function estJour(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
}

export function lireBascule(v: unknown): Bascule | undefined {
  if (!v || typeof v !== "object") return undefined;
  const b = v as Record<string, unknown>;
  return typeof b.projetId === "string" && estJour(b.depuis)
    ? { projetId: b.projetId, depuis: b.depuis }
    : undefined;
}

/**
 * Le projet d'une commande selon le jour ou elle a ete passee : celui
 * de la bascule a partir de sa date, celui de la source avant. La date
 * est lue telle que la boutique l'ecrit, a son heure locale.
 */
export function projetALaDate(
  date: string,
  projetSource: string | undefined,
  bascule: Bascule | undefined,
  projets: { id: string }[]
): string | undefined {
  if (bascule && date.slice(0, 10) >= bascule.depuis) {
    return projetDeLaSource(bascule.projetId, projets) ?? projetSource;
  }
  return projetSource;
}

/**
 * Le projet que prend une commande arrivee sans : le premier projet
 * actif, comme le fait la base (`leads_projet_par_defaut`).
 */
export function projetParDefaut(projets: Projet[]): string | undefined {
  return (projets.find((p) => p.actif) ?? projets[0])?.id;
}

/**
 * Qui travaille avec les projets : les administrateurs, et le robot
 * WhatsApp qui ecrit depuis le WhatsApp de chaque projet. Les agentes,
 * elles, n'en choisissent pas et ne les voient pas : toutes leurs
 * commandes arrivent dans un meme espace.
 */
export function voitLesProjets(profile: { role: string; robot?: boolean } | null | undefined): boolean {
  return Boolean(profile && (profile.role === "Admin" || profile.robot));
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
