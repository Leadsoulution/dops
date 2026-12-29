import "server-only";
import { NextResponse } from "next/server";
import { adminSeulement } from "@/lib/ads/guard";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";
import { lireCharges, lireDepenses, RefusFinance, type SaisieDepense } from "@/lib/supabase/finance";
import { projetChoisi, projetsAffiches } from "@/lib/supabase/projet-actif";
import { listerProjetsCaches } from "@/lib/supabase/projets";
import { projetDeLaSource, projetParDefaut } from "@/lib/projets";
import { estBase, estJour, estPlateforme, type Base } from "@/lib/finance/profit";

/**
 * Le squelette des routes Finance : administrateurs seuls, et une
 * erreur devient une reponse lisible.
 */
export async function avecAdmin(traiter: (qui: { id: string }) => Promise<unknown>) {
  if (!isSupabaseServerConfigured) {
    return NextResponse.json({ error: "Supabase non configure." }, { status: 500 });
  }
  const garde = await adminSeulement();
  if ("refus" in garde) return garde.refus;
  try {
    return NextResponse.json(await traiter({ id: garde.profile.id }));
  } catch (error) {
    if (error instanceof RefusFinance) {
      return NextResponse.json(
        { error: error.message, details: error.details },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

/** Apres une ecriture : les listes a jour, pour recalculer tout de suite. */
export async function listes() {
  const [charges, depenses] = await Promise.all([
    lireCharges(),
    projetsAffiches().then((p) => lireDepenses(p)),
  ]);
  return { charges, depenses };
}

export async function lireCorps(request: Request): Promise<Record<string, unknown>> {
  try {
    const corps = await request.json();
    if (corps && typeof corps === "object" && !Array.isArray(corps)) return corps;
  } catch {
    /* corps absent ou illisible */
  }
  throw new RefusFinance("JSON invalide.");
}

export function lireMontant(v: unknown): number {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 100_000_000) {
    throw new RefusFinance("Montant invalide.");
  }
  return Math.round(n * 100) / 100;
}

export function lireNom(v: unknown): string {
  const nom = typeof v === "string" ? v.trim() : "";
  if (!nom || nom.length > 80) throw new RefusFinance("Nom invalide.");
  return nom;
}

export function lireBase(v: unknown): Base {
  if (!estBase(v)) throw new RefusFinance("Base de calcul invalide.");
  return v;
}

export function lireJour(v: unknown): string {
  if (!estJour(v)) throw new RefusFinance("Date invalide.");
  return v;
}

export function lireSaisie(corps: Record<string, unknown>): SaisieDepense {
  const type = corps.type === "pub" || corps.type === "autre" ? corps.type : null;
  if (!type) throw new RefusFinance("Type de depense invalide.");
  const debut = lireJour(corps.debut);
  const fin = lireJour(corps.fin ?? corps.debut);
  if (fin < debut) throw new RefusFinance("La fin precede le debut.");
  const note = typeof corps.note === "string" && corps.note.trim() ? corps.note.trim().slice(0, 300) : null;
  if (type === "pub") {
    if (!estPlateforme(corps.plateforme)) throw new RefusFinance("Plateforme invalide.");
    return { type, plateforme: corps.plateforme, libelle: null, montant: lireMontant(corps.montant), debut, fin, note, projetId: null };
  }
  return { type, plateforme: null, libelle: lireNom(corps.libelle), montant: lireMontant(corps.montant), debut, fin, note, projetId: null };
}

/**
 * Le projet d'une depense : celui choisi dans la fenetre s'il existe,
 * sinon le projet ouvert, sinon le projet par defaut.
 */
export async function projetDeLaDepense(corps: Record<string, unknown>): Promise<string | null> {
  const projets = await listerProjetsCaches();
  return (
    projetDeLaSource(corps.projetId, projets) ??
    projetDeLaSource(await projetChoisi(), projets) ??
    projetParDefaut(projets) ??
    null
  );
}
