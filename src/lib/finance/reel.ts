/**
 * Les vrais chiffres de la boutique, prets pour le calcul du Simulator.
 *
 * Pur : ni base, ni reseau. Le serveur lui passe les lignes, et les tests
 * aussi.
 */

import { amountValue } from "@/lib/amount";
import type { Frais } from "@/lib/simulateur";

/** Le faux trafic ne coute rien a confirmer : il ne compte pas. */
const SPAM = new Set(["Faux numero", "En double", "TESTE"]);
const CONFIRMES = new Set(["Confirme", "EXPIDER"]);
/** Les colis qui ne seront pas payes. Les memes codes qu'ailleurs. */
const ECHECS = new Set(["RETURNED", "REFUSE", "CANCELED", "CANCELED_TEAM", "OUT_OF_AREA"]);

export type LigneCommande = {
  status: string | null;
  amount: string | null;
  tracking_number: string | null;
  delivery_status_code: string | null;
};

export type ChiffresReels = {
  leads: number;
  confirmees: number;
  livrees: number;
  retournees: number;
  /** Parties, ni livrees ni revenues : leur sort n'est pas connu. */
  enRoute: number;
  /** Ce qu'ont paye les commandes livrees, en dirhams. */
  chiffre: number;
  /** Depense publicitaire relevee dans Advertising, en dirhams. */
  pub: number;
};

export function chiffresReels(
  lignes: LigneCommande[],
  pub: number
): ChiffresReels {
  let leads = 0;
  let confirmees = 0;
  let livrees = 0;
  let retournees = 0;
  let enRoute = 0;
  let chiffre = 0;
  for (const l of lignes) {
    if (SPAM.has(l.status ?? "")) continue;
    leads += 1;
    const parti = Boolean(l.tracking_number);
    // Un colis parti est passe par la confirmation, quel que soit le
    // statut ecrit depuis.
    if (!CONFIRMES.has(l.status ?? "") && !parti) continue;
    confirmees += 1;
    const code = l.delivery_status_code ?? "";
    if (code === "DELIVERED") {
      livrees += 1;
      chiffre += amountValue(l.amount ?? undefined) ?? 0;
    } else if (ECHECS.has(code)) {
      retournees += 1;
    } else if (parti) {
      enRoute += 1;
    }
  }
  return {
    leads,
    confirmees,
    livrees,
    retournees,
    enRoute,
    chiffre: Math.round(chiffre * 100) / 100,
    pub: Math.round(pub * 100) / 100,
  };
}

/** Les frais de la page Finance, avec le cout du produit et la TVA pub. */
export type FraisFinance = Frais & { coutProduit: number; tvaPubPct: number };

/**
 * Le point de depart : les montants que la boutique saisissait dans
 * l'ancienne Finance (livraison 25, emballage 6, confirmation 10,
 * produit 15). Tous se modifient a l'ecran.
 */
export const FRAIS_DEPART: FraisFinance = {
  appelLead: 0,
  appelConfirme: 0,
  appelLivre: 10,
  envoiLivre: 25,
  envoiRetourne: 0,
  preparation: 6,
  codPct: 0,
  coutProduit: 15,
  tvaPubPct: 0,
};

/** Garde les nombres valides, reprend le depart pour le reste. */
export function relireFrais(lu: unknown): FraisFinance {
  const source = (lu && typeof lu === "object" ? lu : {}) as Record<string, unknown>;
  const sortie = { ...FRAIS_DEPART };
  for (const cle of Object.keys(FRAIS_DEPART) as (keyof FraisFinance)[]) {
    const n = Number(source[cle]);
    if (source[cle] !== undefined && source[cle] !== "" && Number.isFinite(n) && n >= 0) {
      sortie[cle] = n;
    }
  }
  return sortie;
}
