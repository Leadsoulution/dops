import "server-only";
import { getSupabaseServerClient } from "./server";
import type { Projet, WhatsappApp } from "@/lib/projets";

/**
 * Les projets : une boutique, une marque. Les commandes de chacun
 * arrivent par ses propres sources ; les agentes ne voient que celles
 * des projets qui leur sont affectes (voir `portee.ts`).
 */

type ProjetRow = { id: string; nom: string; couleur: string; actif: boolean; logo: string | null; central: boolean | null; whatsapp_app: string | null; whatsapp_numero: string | null; created_at: string };

const COLONNES = "id,nom,couleur,actif,logo,central,whatsapp_app,whatsapp_numero,created_at";

const versProjet = (r: ProjetRow): Projet => ({ id: r.id, nom: r.nom, couleur: r.couleur, actif: r.actif, logo: r.logo, central: r.central === true, whatsappApp: r.whatsapp_app === "business" ? "business" : "whatsapp", whatsappNumero: r.whatsapp_numero });

export async function listerProjets(): Promise<Projet[]> {
  const { data, error } = await getSupabaseServerClient()
    .from("projects")
    .select(COLONNES)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(error.message);
  return (data as ProjetRow[]).map(versProjet);
}

/*
 * Relus au plus une fois par minute : chaque lecture de la liste des
 * commandes en a besoin pour nommer le projet de chaque commande.
 */
let cache: { projets: Projet[]; expire: number } | null = null;

export async function listerProjetsCaches(): Promise<Projet[]> {
  if (cache && cache.expire > Date.now()) return cache.projets;
  const projets = await listerProjets();
  cache = { projets, expire: Date.now() + 60_000 };
  return projets;
}

function oublier() {
  cache = null;
}

function messageDoublon(message: string): string {
  return /duplicate|unique/i.test(message) ? "Un projet porte deja ce nom." : message;
}

export async function creerProjet(nom: string, couleur: string): Promise<Projet> {
  const { data, error } = await getSupabaseServerClient()
    .from("projects")
    .insert({ nom, couleur })
    .select(COLONNES)
    .single();
  oublier();
  if (error) throw new Error(messageDoublon(error.message));
  return versProjet(data as ProjetRow);
}

export async function modifierProjet(
  id: string,
  changes: {
    nom?: string;
    couleur?: string;
    actif?: boolean;
    logo?: string | null;
    whatsapp_app?: WhatsappApp;
    whatsapp_numero?: string | null;
  }
): Promise<Projet> {
  const { data, error } = await getSupabaseServerClient()
    .from("projects")
    .update(changes)
    .eq("id", id)
    .select(COLONNES)
    .single();
  oublier();
  if (error) throw new Error(messageDoublon(error.message));
  return versProjet(data as ProjetRow);
}

/** Le nombre de commandes de chaque projet. */
export async function compterCommandesParProjet(projets: Projet[]): Promise<Record<string, number>> {
  const supabase = getSupabaseServerClient();
  const comptes = await Promise.all(
    projets.map(async (p) => {
      const { count, error } = await supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("project_id", p.id);
      if (error) throw new Error(error.message);
      return [p.id, count ?? 0] as const;
    })
  );
  return Object.fromEntries(comptes);
}

/**
 * Supprime un projet qui n'a encore aucune commande. Un projet qui en
 * a se desactive : ses commandes racontent des ventes, elles restent.
 */
export async function supprimerProjet(id: string): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { count, error: e1 } = await supabase
    .from("leads")
    .select("id", { count: "exact", head: true })
    .eq("project_id", id);
  if (e1) throw new Error(e1.message);
  if ((count ?? 0) > 0) throw new Error("Ce projet a des commandes : desactivez-le plutot.");
  const { error } = await supabase.from("projects").delete().eq("id", id);
  oublier();
  if (error) throw new Error(error.message);
}

/** Les noms des comptes qui travaillent sur ce projet (administrateurs compris). */
export async function agentsParProjet(): Promise<{ admins: string[]; parProjet: Map<string, string[]> }> {
  const { data, error } = await getSupabaseServerClient()
    .from("profiles")
    .select("name,role,projets");
  if (error) throw new Error(error.message);
  const admins: string[] = [];
  const parProjet = new Map<string, string[]>();
  for (const p of (data ?? []) as { name: string; role: string; projets: string[] | null }[]) {
    if (p.role === "Admin") {
      admins.push(p.name);
      continue;
    }
    for (const id of p.projets ?? []) {
      const liste = parProjet.get(id);
      if (liste) liste.push(p.name);
      else parProjet.set(id, [p.name]);
    }
  }
  return { admins, parProjet };
}
