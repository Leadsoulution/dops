import type { Groupement } from "@/lib/finance/profit";
import type { Charge, Depense } from "@/lib/finance/profit";

/** Montants, taux et dates de la page Finance ; "—" quand il n'y a rien a diviser. */

const entier = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const deuxDec = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

export const nombre = (n: number) => entier.format(Math.round(n) || 0);

export function mad(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  return `${entier.format(Math.round(n) || 0)} MAD`;
}

/** Un montant saisi : les centimes comptent. */
export function madExact(n: number): string {
  return `${deuxDec.format(n)} MAD`;
}

export function pct(n: number | null): string {
  return n === null || !Number.isFinite(n) ? "—" : `${Math.round(n)} %`;
}

export function fois(n: number | null): string {
  return n === null || !Number.isFinite(n) ? "—" : `${deuxDec.format(Math.round(n * 100) / 100)}x`;
}

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** "10 déc." */
export function jourCourt(jour: string): string {
  const [, m, d] = jour.split("-").map(Number);
  return `${d} ${MOIS[m - 1]}`;
}

/** "10 déc. 2026" */
export function jourLong(jour: string): string {
  return `${jourCourt(jour)} ${jour.slice(0, 4)}`;
}

export function periodeTexte(debut: string, fin: string): string {
  return debut === fin ? jourLong(debut) : `${jourLong(debut)} – ${jourLong(fin)}`;
}

/** L'etiquette d'un groupe : jour, semaine (son lundi), mois ou annee. */
export function libelleGroupe(cle: string, g: Groupement): string {
  if (g === "annee") return cle;
  if (g === "mois") {
    const [y, m] = cle.split("-").map(Number);
    return `${MOIS[m - 1]} ${y}`;
  }
  if (g === "semaine") return `Sem. du ${jourCourt(cle)}`;
  return jourCourt(cle);
}

export const COULEURS = [
  "#2563eb",
  "#16a34a",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#0ea5e9",
  "#ef4444",
  "#14b8a6",
  "#64748b",
  "#a855f7",
];

/** Les listes renvoyees par chaque ecriture, pour recalculer aussitot. */
export type Listes = { charges: Charge[]; depenses: Depense[] };

export type Reponse =
  | { ok: true; listes: Listes }
  | { ok: false; status: number; error: string; details?: unknown };

export async function envoyer(url: string, method: string, body?: unknown): Promise<Reponse> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, status: res.status, error: data.error ?? "Erreur inattendue.", details: data.details };
    }
    return { ok: true, listes: { charges: data.charges, depenses: data.depenses } };
  } catch {
    return { ok: false, status: 0, error: "Le serveur ne repond pas." };
  }
}
