/**
 * Simulateur de rentabilite du paiement a la livraison.
 *
 * On y pose des hypotheses (taux, prix, frais) et il rend le benefice
 * attendu. Rien ici ne lit les vraies commandes : c'est un brouillon
 * pour decider avant de lancer un produit.
 *
 * Les montants d'un marche sont gardes dans sa devise de reference et
 * convertis seulement a l'affichage. Les convertir a chaque bascule
 * MAD / USD les ferait deriver d'un arrondi a l'autre.
 */

export type Frais = {
  appelLead: number;
  appelConfirme: number;
  appelLivre: number;
  envoiLivre: number;
  envoiRetourne: number;
  preparation: number;
  /** En pourcentage du chiffre d'affaires. */
  codPct: number;
};

export type Vente = {
  confirmationPct: number;
  livraisonPct: number;
  coutProduit: number;
  coutLead: number;
  tvaPubPct: number;
  prixVente: number;
  /** "leads" : on part des prospects. "stock" : des pieces a ecouler. */
  mode: "leads" | "stock";
  volume: number;
};

export type Marche = {
  cle: string;
  nom: string;
  /** Deux lettres affichees devant le nom. */
  /** La devise du pays, celle du bouton de bascule. */
  devise: string;
  /** La devise dans laquelle frais et prix sont gardes. */
  reference: string;
  frais: Frais;
  vente: Vente;
  /** Affiche en dollars a l'ouverture. */
  enUsd: boolean;
};

const vente = (coutProduit: number, coutLead: number, prixVente: number): Vente => ({
  confirmationPct: 60,
  livraisonPct: 60,
  coutProduit,
  coutLead,
  tvaPubPct: 0,
  prixVente,
  mode: "leads",
  volume: 100,
});

const FRAIS_GOLFE: Frais = {
  appelLead: 0.5,
  appelConfirme: 2,
  appelLivre: 3,
  envoiLivre: 7.99,
  envoiRetourne: 0,
  preparation: 1,
  codPct: 5,
};

/** Les frais ci-dessous sont un point de depart : tous se modifient a l'ecran. */
export const MARCHES: Marche[] = [
  {
    cle: "lb", nom: "Lebanon", devise: "USD", reference: "USD", enUsd: false,
    frais: {
      appelLead: 0.1, appelConfirme: 0, appelLivre: 0,
      envoiLivre: 8.5, envoiRetourne: 0, preparation: 0, codPct: 5,
    },
    vente: vente(3, 3, 29.99),
  },
  {
    cle: "ma", nom: "Morocco", devise: "MAD", reference: "MAD", enUsd: false,
    frais: {
      appelLead: 3, appelConfirme: 0, appelLivre: 15,
      envoiLivre: 35, envoiRetourne: 0, preparation: 10, codPct: 0,
    },
    vente: vente(30, 30, 299),
  },
  {
    cle: "sa", nom: "Saudi Arabia", devise: "SAR", reference: "USD", enUsd: true,
    frais: FRAIS_GOLFE, vente: vente(3, 3, 39),
  },
  {
    cle: "om", nom: "Oman", devise: "OMR", reference: "USD", enUsd: true,
    frais: FRAIS_GOLFE, vente: vente(3, 3, 39),
  },
];

export const CLE_PERSO = "perso";
export type MarchePerso = { nom: string; devise: string; taux: number };

/** Un marche ajoute a la main : ses frais partent de zero, a saisir. */
export function marchePerso(p: MarchePerso): Marche {
  const prix = (usd: number) => Math.round(usd * p.taux * 100) / 100;
  return {
    cle: CLE_PERSO,
    nom: p.nom,
    devise: p.devise,
    reference: p.devise,
    enUsd: false,
    frais: {
      appelLead: 0, appelConfirme: 0, appelLivre: 0,
      envoiLivre: 0, envoiRetourne: 0, preparation: 0, codPct: 0,
    },
    vente: vente(prix(3), prix(3), prix(29.99)),
  };
}

/** Unites de chaque devise pour un dollar, quand le service est muet. */
export const TAUX_SECOURS: Record<string, number> = {
  USD: 1, MAD: 9.2, SAR: 3.75, OMR: 0.3845,
};

/** Convertit un montant ; `taux` donne les unites pour un dollar. */
export function convertir(
  montant: number,
  de: string,
  vers: string,
  taux: Record<string, number>
): number {
  if (de === vers) return montant;
  return (montant / (taux[de] || 1)) * (taux[vers] || 1);
}

const positif = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
const pourcent = (n: number) => Math.min(100, positif(n));

export function simuler(v: Vente, f: Frais) {
  const confirmation = pourcent(v.confirmationPct) / 100;
  const livraison = pourcent(v.livraisonPct) / 100;
  const volume = positif(v.volume);

  const leads =
    v.mode === "leads"
      ? volume
      : confirmation * livraison > 0
        ? volume / (confirmation * livraison)
        : 0;
  const confirmees = leads * confirmation;
  const livrees = confirmees * livraison;

  return compter(
    {
      leads,
      confirmees,
      livrees,
      retournees: confirmees - livrees,
      chiffre: livrees * positif(v.prixVente),
      pubHt: leads * positif(v.coutLead),
    },
    v,
    f
  );
}

/** Des commandes deja comptees : simulees, ou bien reelles. */
export type Compte = {
  leads: number;
  confirmees: number;
  livrees: number;
  retournees: number;
  /** Ce qu'ont paye les commandes livrees. */
  chiffre: number;
  /** Depense publicitaire hors taxe. */
  pubHt: number;
};

/**
 * Les couts et le benefice d'un compte de commandes.
 *
 * Partage entre le Simulator, qui part de taux supposes, et la page
 * Finance, qui part des vraies commandes : les deux appliquent ainsi
 * exactement les memes formules.
 */
export function compter(
  c: Compte,
  v: Pick<Vente, "tvaPubPct" | "coutProduit">,
  f: Frais
) {
  const { leads, confirmees, livrees, retournees, chiffre, pubHt } = c;
  const pubTva = (pubHt * positif(v.tvaPubPct)) / 100;
  const appelLead = leads * positif(f.appelLead);
  const appelConfirme = confirmees * positif(f.appelConfirme);
  const appelLivre = livrees * positif(f.appelLivre);
  const envoiLivre = livrees * positif(f.envoiLivre);
  const envoiRetourne = retournees * positif(f.envoiRetourne);

  const pub = pubHt + pubTva;
  const appels = appelLead + appelConfirme + appelLivre;
  const envois = envoiLivre + envoiRetourne;
  const preparation = confirmees * positif(f.preparation);
  const cod = (chiffre * positif(f.codPct)) / 100;
  const produit = livrees * positif(v.coutProduit);

  const couts = pub + appels + envois + preparation + cod + produit;
  const benefice = chiffre - couts;
  const multiplicateurTva = 1 + positif(v.tvaPubPct) / 100;

  return {
    leads, confirmees, livrees, retournees,
    chiffre, couts, benefice,
    pubHt, pubTva, pub,
    appelLead, appelConfirme, appelLivre, appels,
    envoiLivre, envoiRetourne, envois,
    preparation, cod, produit,
    beneficeParLivree: livrees > 0 ? benefice / livrees : 0,
    roas: pub > 0 ? chiffre / pub : 0,
    roi: couts > 0 ? (benefice / couts) * 100 : 0,
    /** Le cout par lead au-dela duquel on perd de l'argent. */
    coutLeadMax: leads > 0 ? (benefice + pub) / (leads * multiplicateurTva) : 0,
  };
}

/**
 * Partage `total` traits entre des valeurs, en proportion. Rend, pour
 * chaque trait, l'indice de sa valeur ; vide si tout est a zero.
 *
 * Une valeur non nulle garde toujours au moins un trait : un petit cout
 * doit rester visible. Le plus gros absorbe la difference.
 */
export function repartir(valeurs: number[], total: number): number[] {
  const somme = valeurs.reduce((s, v) => s + positif(v), 0);
  if (somme <= 0) return [];
  const parts = valeurs.map((v) =>
    positif(v) > 0 ? Math.max(1, Math.round((v / somme) * total)) : 0
  );
  const plusGros = parts.indexOf(Math.max(...parts));
  parts[plusGros] += total - parts.reduce((s, n) => s + n, 0);
  return parts.flatMap((n, i) => Array<number>(n).fill(i));
}

export type Resultat = ReturnType<typeof simuler>;
export type Niveau = "perte" | "faible" | "saine" | "excellente";

/** Arrondi comme a l'ecran : 14,96 % s'affiche 15,0 % et se juge pareil. */
export function niveauRoi(roi: number): Niveau {
  const r = Math.round(roi * 10) / 10;
  if (r < 0) return "perte";
  if (r < 15) return "faible";
  if (r < 40) return "saine";
  return "excellente";
}

export type Levier = "confirmation" | "livraison" | "coutLead" | "prixVente" | "coutProduit";

/**
 * Le point faible : le levier dont une petite amelioration rapporterait
 * le plus. `null` si aucun ne change rien, faute de volume par exemple.
 */
export function pointFaible(v: Vente, f: Frais): Levier | null {
  const base = simuler(v, f).benefice;
  const essais: [Levier, Partial<Vente>][] = [
    ["confirmation", { confirmationPct: pourcent(v.confirmationPct + 5) }],
    ["livraison", { livraisonPct: pourcent(v.livraisonPct + 5) }],
    ["coutLead", { coutLead: v.coutLead * 0.9 }],
    ["prixVente", { prixVente: v.prixVente * 1.05 }],
    ["coutProduit", { coutProduit: v.coutProduit * 0.9 }],
  ];
  let meilleur: Levier | null = null;
  let gainMax = 0.0001;
  for (const [levier, changement] of essais) {
    const gain = simuler({ ...v, ...changement }, f).benefice - base;
    if (gain > gainMax) {
      gainMax = gain;
      meilleur = levier;
    }
  }
  return meilleur;
}

/** "12,5" comme "12.5" ; vide ou illisible vaut zero, jamais negatif. */
export function lireNombre(texte: string): number {
  return positif(Number.parseFloat(texte.replace(/\s/g, "").replace(",", ".")));
}

export type Scenario = { vente: Vente; frais: Frais; enUsd: boolean };
export type Etat = {
  marche: string;
  perso: MarchePerso | null;
  scenarios: Record<string, Scenario>;
};

export const ETAT_INITIAL: Etat = { marche: "ma", perso: null, scenarios: {} };

export function marchesDe(etat: Etat): Marche[] {
  return etat.perso ? [...MARCHES, marchePerso(etat.perso)] : MARCHES;
}

export function scenarioDe(etat: Etat, marche: Marche): Scenario {
  return (
    etat.scenarios[marche.cle] ?? {
      vente: marche.vente,
      frais: marche.frais,
      enUsd: marche.enUsd,
    }
  );
}

function objet(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

/** Reprend les nombres valides de `lu`, et les valeurs de depart sinon. */
function nombres<T extends object>(depart: T, lu: unknown): T {
  const source = objet(lu);
  const sortie: Record<string, unknown> = { ...(depart as Record<string, unknown>) };
  for (const [cle, valeur] of Object.entries(depart)) {
    const n = source[cle];
    if (typeof valeur === "number" && typeof n === "number" && Number.isFinite(n) && n >= 0) {
      sortie[cle] = n;
    }
  }
  return sortie as T;
}

/**
 * Relit ce que le navigateur a garde. Un contenu abime ou d'une version
 * passee ne doit pas casser la page : chaque champ douteux reprend sa
 * valeur de depart.
 */
export function relireEtat(json: string | null): Etat {
  let lu: Record<string, unknown>;
  try {
    lu = objet(JSON.parse(json ?? ""));
  } catch {
    return ETAT_INITIAL;
  }
  const p = objet(lu.perso);
  const perso =
    typeof p.nom === "string" && p.nom &&
    typeof p.devise === "string" && p.devise &&
    typeof p.taux === "number" && p.taux > 0
      ? { nom: p.nom, devise: p.devise, taux: p.taux }
      : null;

  const etat: Etat = { marche: "ma", perso, scenarios: {} };
  const gardes = objet(lu.scenarios);
  for (const m of marchesDe(etat)) {
    if (!gardes[m.cle]) continue;
    const s = objet(gardes[m.cle]);
    etat.scenarios[m.cle] = {
      vente: {
        ...nombres(m.vente, s.vente),
        mode: objet(s.vente).mode === "stock" ? "stock" : "leads",
      },
      frais: nombres(m.frais, s.frais),
      enUsd: typeof s.enUsd === "boolean" ? s.enUsd : m.enUsd,
    };
  }
  const choisi = marchesDe(etat).find((m) => m.cle === lu.marche);
  if (choisi) etat.marche = choisi.cle;
  return etat;
}
