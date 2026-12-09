import "server-only";
import { getSupabaseServerClient } from "./server";
import {
  assignesPermis,
  estAdmin,
  estPriorite,
  estStatut,
  peutSupprimer,
  peutVoir,
  type CommentaireTache,
  type Personne,
  type Tache,
} from "@/lib/taches";

/**
 * Lecture et ecriture des taches.
 *
 * Chaque fonction recoit la personne connectee et applique elle-meme la
 * regle d'acces : la route n'a pas a s'en souvenir, et une route oubliee
 * ne peut pas ouvrir les taches des autres.
 */

type Qui = { id: string; role: string; name: string };

type Ligne = {
  id: string;
  parent_id: string | null;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  assignee_ids: string[] | null;
  due_date: string | null;
  position: number;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  task_comments?: { count: number }[];
};

const COLONNES =
  "id,parent_id,title,description,status,priority,assignee_ids,due_date,position,created_by,created_by_name,created_at,updated_at,completed_at,task_comments(count)";

function versTache(l: Ligne): Tache {
  return {
    id: l.id,
    parentId: l.parent_id,
    title: l.title,
    description: l.description,
    status: estStatut(l.status) ? l.status : "a_faire",
    priority: estPriorite(l.priority) ? l.priority : null,
    assigneeIds: l.assignee_ids ?? [],
    dueDate: l.due_date,
    position: l.position,
    createdBy: l.created_by,
    createdByName: l.created_by_name,
    createdAt: l.created_at,
    updatedAt: l.updated_at,
    completedAt: l.completed_at,
    commentCount: l.task_comments?.[0]?.count ?? 0,
  };
}

export class RefusTache extends Error {
  constructor(message: string, readonly status = 403) {
    super(message);
  }
}

/** Les taches que cette personne a le droit de voir. */
export async function listerTaches(qui: Qui): Promise<Tache[]> {
  const db = getSupabaseServerClient();

  if (estAdmin(qui)) {
    const { data, error } = await db.from("tasks").select(COLONNES).limit(5000);
    if (error) throw new Error(error.message);
    return (data as Ligne[]).map(versTache);
  }

  // Ses taches, puis les sous-taches de celles-ci. Le filtre est fait
  // par la base : les taches des autres ne quittent jamais le serveur.
  const { data: miennes, error } = await db
    .from("tasks")
    .select(COLONNES)
    .contains("assignee_ids", [qui.id])
    .limit(5000);
  if (error) throw new Error(error.message);
  const taches = (miennes as Ligne[]).map(versTache);

  const ids = taches.map((t) => t.id);
  if (ids.length > 0) {
    const { data: filles, error: e2 } = await db
      .from("tasks")
      .select(COLONNES)
      .in("parent_id", ids);
    if (e2) throw new Error(e2.message);
    const connues = new Set(ids);
    for (const f of (filles as Ligne[]).map(versTache)) {
      if (!connues.has(f.id)) taches.push(f);
    }
  }
  return taches;
}

/** La tache et son parent, si cette personne peut la voir. */
async function lireVisible(qui: Qui, id: string) {
  const db = getSupabaseServerClient();
  const { data, error } = await db.from("tasks").select(COLONNES).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new RefusTache("Tache introuvable.", 404);
  const tache = versTache(data as Ligne);

  let parent: Tache | null = null;
  if (tache.parentId) {
    const { data: p } = await db
      .from("tasks")
      .select(COLONNES)
      .eq("id", tache.parentId)
      .maybeSingle();
    parent = p ? versTache(p as Ligne) : null;
  }
  // Introuvable plutot qu'interdit : dire "interdit" confirmerait
  // qu'une tache existe a cette adresse.
  if (!peutVoir(qui, tache, parent)) throw new RefusTache("Tache introuvable.", 404);
  return { tache, parent };
}

function texte(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

function jour(v: unknown): string | null {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

export async function creerTache(qui: Qui, corps: Record<string, unknown>): Promise<Tache> {
  const titre = texte(corps.title, 500);
  if (!titre) throw new RefusTache("Le nom de la tache est obligatoire.", 400);

  let parentId: string | null = null;
  if (typeof corps.parentId === "string" && corps.parentId) {
    // Une sous-tache ne s'ajoute qu'a une tache que l'on voit.
    await lireVisible(qui, corps.parentId);
    parentId = corps.parentId;
  }

  const demandes = Array.isArray(corps.assigneeIds)
    ? corps.assigneeIds.filter((x): x is string => typeof x === "string")
    : [];
  const statut = estStatut(corps.status) ? corps.status : "a_faire";

  const db = getSupabaseServerClient();
  const { data, error } = await db
    .from("tasks")
    .insert({
      parent_id: parentId,
      title: titre,
      description: texte(corps.description, 20000),
      status: statut,
      priority: estPriorite(corps.priority) ? corps.priority : null,
      assignee_ids: assignesPermis(qui, demandes),
      due_date: jour(corps.dueDate),
      position: typeof corps.position === "number" ? corps.position : Date.now() / 1000,
      created_by: qui.id,
      created_by_name: qui.name,
      completed_at: statut === "termine" ? new Date().toISOString() : null,
    })
    .select(COLONNES)
    .single();
  if (error) throw new Error(error.message);
  return versTache(data as Ligne);
}

export async function modifierTache(
  qui: Qui,
  id: string,
  corps: Record<string, unknown>
): Promise<Tache> {
  const { tache } = await lireVisible(qui, id);
  const maj: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if ("title" in corps) {
    const titre = texte(corps.title, 500);
    if (!titre) throw new RefusTache("Le nom de la tache est obligatoire.", 400);
    maj.title = titre;
  }
  if ("description" in corps) maj.description = texte(corps.description, 20000);
  if ("status" in corps) {
    if (!estStatut(corps.status)) throw new RefusTache("Statut inconnu.", 400);
    maj.status = corps.status;
    // L'heure de fin se pose en entrant dans "termine" et s'efface en
    // en sortant : rouvrir une tache la rend de nouveau a faire.
    if (corps.status === "termine" && tache.status !== "termine") {
      maj.completed_at = new Date().toISOString();
    } else if (corps.status !== "termine") {
      maj.completed_at = null;
    }
  }
  if ("priority" in corps) {
    maj.priority = estPriorite(corps.priority) ? corps.priority : null;
  }
  if ("dueDate" in corps) maj.due_date = jour(corps.dueDate);
  if ("position" in corps && typeof corps.position === "number") {
    maj.position = corps.position;
  }
  if ("assigneeIds" in corps) {
    if (!estAdmin(qui)) {
      throw new RefusTache("Seul un administrateur peut changer les personnes assignees.");
    }
    const demandes = Array.isArray(corps.assigneeIds)
      ? corps.assigneeIds.filter((x): x is string => typeof x === "string")
      : [];
    maj.assignee_ids = assignesPermis(qui, demandes);
  }

  const db = getSupabaseServerClient();
  const { data, error } = await db
    .from("tasks")
    .update(maj)
    .eq("id", id)
    .select(COLONNES)
    .single();
  if (error) throw new Error(error.message);
  return versTache(data as Ligne);
}

export async function supprimerTache(qui: Qui, id: string): Promise<void> {
  const { tache } = await lireVisible(qui, id);
  if (!peutSupprimer(qui, tache)) {
    throw new RefusTache("Seul l'administrateur ou l'auteur de la tache peut la supprimer.");
  }
  const db = getSupabaseServerClient();
  const { error } = await db.from("tasks").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

type LigneCommentaire = {
  id: string;
  task_id: string;
  author_id: string | null;
  author_name: string | null;
  body: string;
  created_at: string;
};

function versCommentaire(l: LigneCommentaire): CommentaireTache {
  return {
    id: l.id,
    taskId: l.task_id,
    authorId: l.author_id,
    authorName: l.author_name,
    body: l.body,
    createdAt: l.created_at,
  };
}

export async function listerCommentaires(qui: Qui, taskId: string): Promise<CommentaireTache[]> {
  await lireVisible(qui, taskId);
  const db = getSupabaseServerClient();
  const { data, error } = await db
    .from("task_comments")
    .select("id,task_id,author_id,author_name,body,created_at")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data as LigneCommentaire[]).map(versCommentaire);
}

export async function commenter(
  qui: Qui,
  taskId: string,
  corps: Record<string, unknown>
): Promise<CommentaireTache> {
  await lireVisible(qui, taskId);
  const texteCommentaire = texte(corps.body, 5000);
  if (!texteCommentaire) throw new RefusTache("Le commentaire est vide.", 400);
  const db = getSupabaseServerClient();
  const { data, error } = await db
    .from("task_comments")
    .insert({
      task_id: taskId,
      author_id: qui.id,
      // Le nom vient de la session, jamais du navigateur.
      author_name: qui.name,
      body: texteCommentaire,
    })
    .select("id,task_id,author_id,author_name,body,created_at")
    .single();
  if (error) throw new Error(error.message);
  return versCommentaire(data as LigneCommentaire);
}

/**
 * Les noms et couleurs a afficher sur les avatars.
 *
 * Un administrateur recoit tous les comptes, pour assigner. Un
 * agent ne recoit que les personnes deja presentes sur ses taches :
 * il n'assigne personne, et n'a pas a connaitre toute l'equipe.
 */
export async function personnesVisibles(qui: Qui, taches: Tache[]): Promise<Personne[]> {
  const db = getSupabaseServerClient();
  let requete = db.from("profiles").select("id,name,avatar_color,status");
  if (!estAdmin(qui)) {
    const ids = [...new Set([qui.id, ...taches.flatMap((t) => t.assigneeIds)])];
    requete = requete.in("id", ids);
  }
  const { data, error } = await requete;
  if (error) throw new Error(error.message);
  return (data as { id: string; name: string; avatar_color: string; status: string }[])
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatarColor: p.avatar_color,
      actif: p.status === "Actif",
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
