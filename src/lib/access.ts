/**
 * Sections de l'application et droits d'acces.
 *
 * Une seule liste sert a trois choses : cocher les acces d'un compte,
 * masquer les entrees de la barre laterale, et refuser une page ouverte
 * par son adresse. Les separer aurait garanti qu'elles finissent par
 * diverger.
 *
 * Ce fichier ne contient volontairement aucun composant ni icone : il
 * est importe aussi bien par l'interface que par la couche serveur.
 */

export type AppSection = {
  key: string;
  label: string;
  href: string;
  /** Regroupement affiche dans la barre laterale. */
  group: string;
  /**
   * Pages filles, listees sous l'entree dans la barre laterale.
   *
   * Elles partagent l'acces du parent et ne figurent donc pas dans les
   * cases a cocher d'un compte : une sous-page n'a pas de droit propre,
   * elle detaille la section a laquelle on a deja acces.
   */
  children?: { label: string; href: string }[];
  /**
   * Ouverte a tous les comptes, sans case a cocher. Ce que chacun y
   * voit est decide par le serveur : les Taches montrent a un agent
   * les siennes seulement, et toutes a un administrateur.
   */
  toujours?: boolean;
};

export const APP_SECTIONS: AppSection[] = [
  { key: "dashboard", label: "Tableau de bord", href: "/dashboard", group: "PRINCIPAL" },
  { key: "leads", label: "Leads / Commandes", href: "/", group: "PRINCIPAL" },
  {
    key: "confirmation",
    label: "Confirmation",
    href: "/confirmation",
    group: "PRINCIPAL",
    children: [
      { label: "Confirmation", href: "/confirmation/agents" },
      { label: "Livraison", href: "/confirmation/livraison" },
      { label: "Paiement de confirmatrice", href: "/confirmation/paiement" },
    ],
  },
  /*
   * L'adresse ne peut pas etre "/suivi" : "/suivi-CODE" est la page
   * publique de suivi des colis, et le proxy laisse passer tout ce
   * qui commence par "/suivi-" sans demander de compte.
   */
  { key: "suivi", label: "Suivi", href: "/relances", group: "PRINCIPAL" },
  { key: "perf-agents", label: "Perf. Agents", href: "/perf-agents", group: "PRINCIPAL" },
  { key: "taches", label: "Taches", href: "/taches", group: "PRINCIPAL", toujours: true },
  { key: "products", label: "Produits", href: "/products", group: "COMMERCE" },
  { key: "inventaire", label: "Inventaire", href: "/inventaire", group: "COMMERCE" },
  { key: "integrations", label: "Integrations", href: "/integrations", group: "COMMERCE" },
  { key: "advertising", label: "Advertising", href: "/advertising", group: "COMMERCE" },
  { key: "fournisseurs", label: "Fournisseurs", href: "/fournisseurs", group: "OPERATIONS" },
  { key: "villes", label: "Villes de livraison", href: "/villes", group: "DONNEES MAITRES" },
  { key: "finance", label: "Finance", href: "/finance", group: "GESTION" },
  { key: "simulator", label: "Simulator", href: "/simulator", group: "GESTION" },
  {
    key: "multi-agents",
    label: "Systeme multi-agents",
    href: "/multi-agents",
    group: "GESTION",
  },
  { key: "projets", label: "Projets", href: "/projets", group: "GESTION" },
  { key: "utilisateurs", label: "Utilisateurs", href: "/utilisateurs", group: "GESTION" },
  { key: "parametres", label: "Parametres", href: "/parametres", group: "GESTION" },
];

/** Les sections qu'on coche une a une sur un compte. */
export const ALL_SECTION_KEYS = APP_SECTIONS.filter((s) => !s.toujours).map(
  (s) => s.key
);

const SECTIONS_TOUJOURS = APP_SECTIONS.filter((s) => s.toujours).map((s) => s.key);

/** Acces donnes par defaut a un nouvel agent. */
export const DEFAULT_AGENT_SECTIONS = ["leads", "confirmation"];

/**
 * Section correspondant a une adresse. "/" est un cas particulier :
 * c'est la page des commandes, et tout chemin la prefixerait.
 */
export function sectionForPath(pathname: string): AppSection | undefined {
  if (pathname === "/") return APP_SECTIONS.find((s) => s.href === "/");
  return APP_SECTIONS.find(
    (s) => s.href !== "/" && (pathname === s.href || pathname.startsWith(`${s.href}/`))
  );
}

/**
 * Section qu'un administrateur garde toujours : c'est depuis la page
 * Utilisateurs qu'on redonne un acces. La lui retirer fermerait la porte
 * a clef de l'interieur, sans personne pour rouvrir.
 */
export const ADMIN_LOCKED_SECTION = "utilisateurs";

/**
 * Acces effectifs d'un compte : ses cases cochees, plus les sections
 * ouvertes a tous, plus le verrou administrateur.
 */
export function effectiveAccess(profile: {
  role: string;
  pageAccess: string[];
}): string[] {
  const acces = new Set([...profile.pageAccess, ...SECTIONS_TOUJOURS]);
  if (profile.role === "Admin") acces.add(ADMIN_LOCKED_SECTION);
  // Dans l'ordre de la barre laterale : la premiere page autorisee
  // reste celle qu'on attend, et non la derniere ajoutee.
  return APP_SECTIONS.map((s) => s.key).filter((k) => acces.has(k));
}

/**
 * Chacun choisit les sections de sa barre laterale, administrateur
 * compris. Seule la page Utilisateurs reste imposee a un administrateur.
 */
export function canAccess(
  profile: { role: string; pageAccess: string[] } | null,
  pathname: string
): boolean {
  if (!profile) return false;
  const section = sectionForPath(pathname);
  // Une page hors liste (page inconnue) n'est pas une page protegee.
  if (!section) return true;
  return effectiveAccess(profile).includes(section.key);
}

/** Premiere page autorisee, ou renvoyer quelqu'un qui n'a rien a faire ici. */
export function firstAllowedHref(profile: {
  role: string;
  pageAccess: string[];
}): string {
  // Les Taches, ouvertes a tous, ne servent de page d'arrivee que si
  // le compte n'a rien d'autre.
  const allowed = effectiveAccess(profile);
  const section =
    APP_SECTIONS.find((s) => !s.toujours && allowed.includes(s.key)) ??
    APP_SECTIONS.find((s) => allowed.includes(s.key));
  return section?.href ?? "/utilisateurs";
}
