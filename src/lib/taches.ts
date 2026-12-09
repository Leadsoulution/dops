/**
 * Taches de l'equipe, sur le modele de ClickUp.
 *
 * Ce fichier ne contient que des donnees et des regles, sans composant
 * ni acces a la base : il est lu par l'ecran comme par le serveur, et
 * les regles d'acces doivent etre les memes des deux cotes.
 */

export type StatutTache = "a_faire" | "en_cours" | "termine";
export type PrioriteTache = "urgente" | "haute" | "normale" | "basse";

export type Tache = {
  id: string;
  parentId: string | null;
  title: string;
  description: string | null;
  status: StatutTache;
  priority: PrioriteTache | null;
  assigneeIds: string[];
  /** "AAAA-MM-JJ", sans heure : une echeance est un jour. */
  dueDate: string | null;
  position: number;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  /** Nombre de commentaires, pour l'icone de la ligne. */
  commentCount: number;
};

export type CommentaireTache = {
  id: string;
  taskId: string;
  authorId: string | null;
  authorName: string | null;
  body: string;
  createdAt: string;
};

/** Une personne a qui l'on peut assigner une tache. */
export type Personne = {
  id: string;
  name: string;
  avatarColor: string;
  /** Un compte desactive garde son avatar mais ne se propose plus. */
  actif: boolean;
};

/** Dans l'ordre ou ClickUp les montre : de ce qui attend a ce qui est fini. */
export const STATUTS: { key: StatutTache; libelle: string; couleur: string; pastille: string }[] = [
  { key: "a_faire", libelle: "A FAIRE", couleur: "#87909E", pastille: "bg-gray-400" },
  { key: "en_cours", libelle: "EN COURS", couleur: "#2563EB", pastille: "bg-blue-600" },
  { key: "termine", libelle: "TERMINE", couleur: "#059669", pastille: "bg-emerald-600" },
];

export const PRIORITES: { key: PrioriteTache; libelle: string; couleur: string }[] = [
  { key: "urgente", libelle: "Urgente", couleur: "#DC2626" },
  { key: "haute", libelle: "Haute", couleur: "#EAB308" },
  { key: "normale", libelle: "Normale", couleur: "#2563EB" },
  { key: "basse", libelle: "Basse", couleur: "#9CA3AF" },
];

export function estStatut(v: unknown): v is StatutTache {
  return STATUTS.some((s) => s.key === v);
}

export function estPriorite(v: unknown): v is PrioriteTache {
  return PRIORITES.some((p) => p.key === v);
}

type Qui = { id: string; role: string };

export const estAdmin = (qui: Qui) => qui.role === "Admin";

/**
 * Cette personne voit-elle cette tache ?
 *
 * Un administrateur voit tout. Un agent voit les taches ou il est
 * assigne, et les sous-taches de celles-ci : ouvrir sa tache et y
 * trouver une liste a trous laisserait croire qu'il ne reste rien.
 */
export function peutVoir(
  qui: Qui,
  tache: Pick<Tache, "assigneeIds">,
  parent?: Pick<Tache, "assigneeIds"> | null
): boolean {
  if (estAdmin(qui)) return true;
  if (tache.assigneeIds.includes(qui.id)) return true;
  return !!parent && parent.assigneeIds.includes(qui.id);
}

/**
 * Seul un administrateur choisit qui fait quoi. Un agent qui cree une
 * tache se l'assigne a lui-meme : sinon il pourrait remplir la liste
 * d'un collegue, ou creer une tache que lui-meme ne verrait plus.
 */
export function assignesPermis(qui: Qui, demandes: string[]): string[] {
  if (estAdmin(qui)) return [...new Set(demandes)];
  return [qui.id];
}

/** Supprimer : l'administrateur, ou la personne qui a cree la tache. */
export function peutSupprimer(qui: Qui, tache: Pick<Tache, "createdBy">): boolean {
  return estAdmin(qui) || tache.createdBy === qui.id;
}

/**
 * Une echeance depassee, pour la mettre en rouge comme ClickUp. Une
 * tache terminee n'est jamais en retard : elle est faite.
 */
export function enRetard(
  tache: Pick<Tache, "dueDate" | "status">,
  aujourdhui: string
): boolean {
  return !!tache.dueDate && tache.status !== "termine" && tache.dueDate < aujourdhui;
}

/**
 * Position a donner a une tache posee entre deux autres. `null` pour
 * "rien avant" ou "rien apres".
 */
export function positionEntre(avant: number | null, apres: number | null): number {
  if (avant === null && apres === null) return 1000;
  if (avant === null) return (apres as number) - 1000;
  if (apres === null) return avant + 1000;
  return (avant + apres) / 2;
}

/** Ordre d'affichage dans un groupe : position, puis anciennete. */
export function trierTaches<T extends Pick<Tache, "position" | "createdAt">>(taches: T[]): T[] {
  return [...taches].sort(
    (a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt)
  );
}
