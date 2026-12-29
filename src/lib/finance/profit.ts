import { moroccoDateShift } from "@/lib/morocco-day";

/**
 * Le profit reel, calcule a partir des commandes et des charges saisies.
 *
 * Meme logique que le Simulator (chiffre d'affaires des livrees, moins
 * chaque frais multiplie par le nombre de commandes qui le declenchent),
 * mais sur des nombres mesures et non estimes. Aucune valeur de charge
 * n'est ecrite ici : tout montant vient de ce que l'administrateur a
 * saisi.
 *
 * Module pur : il recoit des comptes par jour deja agreges par le
 * serveur, et ne touche ni a la base ni au navigateur.
 */

export type Base = "lead" | "confirmee" | "livree" | "retournee" | "fixe";

export const BASES: { id: Base; label: string }[] = [
  { id: "livree", label: "par commande livree" },
  { id: "confirmee", label: "par commande confirmee" },
  { id: "lead", label: "par lead" },
  { id: "retournee", label: "par commande retournee" },
  { id: "fixe", label: "montant fixe par mois" },
];

export function estBase(v: unknown): v is Base {
  return BASES.some((b) => b.id === v);
}

/** Un montant et le jour a partir duquel il vaut ; null : depuis toujours. */
export type Montant = { montant: number; depuis: string | null };

export type Charge = {
  id: string;
  nom: string;
  base: Base;
  active: boolean;
  ordre: number;
  montants: Montant[];
};

export type Plateforme = "meta" | "tiktok" | "snapchat" | "google" | "autre";

export const PLATEFORMES: { id: Plateforme; label: string }[] = [
  { id: "meta", label: "Meta" },
  { id: "tiktok", label: "TikTok" },
  { id: "snapchat", label: "Snapchat" },
  { id: "google", label: "Google" },
  { id: "autre", label: "Autre" },
];

export function estPlateforme(v: unknown): v is Plateforme {
  return PLATEFORMES.some((p) => p.id === v);
}

/**
 * Une depense saisie : de la publicite (Ad Spend) ou un autre frais.
 * Elle couvre les jours `debut` a `fin` compris, et son montant est
 * reparti a parts egales sur ces jours.
 */
export type Depense = {
  id: string;
  type: "pub" | "autre";
  plateforme: Plateforme | null;
  libelle: string | null;
  montant: number;
  debut: string;
  fin: string;
  note: string | null;
  /** Le projet dont la depense fait la pub ou les frais. */
  projetId?: string | null;
};

/** Les comptes d'une journee, commandes rattachees a leur date de creation. */
export type Jour = {
  jour: string;
  leads: number;
  confirmees: number;
  livrees: number;
  retournees: number;
  enCours: number;
  ca: number;
  speedafExpediees: number;
  speedafLivrees: number;
  speedafRetournees: number;
};

export const JOUR_VIDE: Omit<Jour, "jour"> = {
  leads: 0,
  confirmees: 0,
  livrees: 0,
  retournees: 0,
  enCours: 0,
  ca: 0,
  speedafExpediees: 0,
  speedafLivrees: 0,
  speedafRetournees: 0,
};

/**
 * Le premier jour suivi par la page Finance.
 *
 * Les commandes creees avant n'entrent dans aucun calcul : leurs
 * charges n'ont jamais ete saisies, et les compter ferait un profit
 * sans rapport avec la realite. Choisi par l'administrateur.
 */
export const FINANCE_DEBUT = "2026-12-24";

/**
 * Les bornes d'une periode demandee, ramenees a partir de
 * `FINANCE_DEBUT`, et la periode precedente de meme duree (vide si
 * elle tombe avant). `fromDay` absent : "Maximum", depuis le debut.
 * Une periode entierement anterieure ressort vide (debut apres fin).
 */
export function bornesFinance(
  fromDay: string | undefined,
  toDay: string,
  depart = FINANCE_DEBUT
): { debut: string; fin: string; precedente: { debut: string; fin: string } } {
  const demande = fromDay && fromDay <= toDay ? fromDay : depart;
  const debut = demande < depart ? depart : demande;
  const fin = toDay;
  if (debut > fin) {
    return { debut, fin, precedente: { debut, fin } };
  }
  const duree = dureeJours(debut, fin);
  const precDebut = moroccoDateShift(debut, -duree);
  const precFin = moroccoDateShift(debut, -1);
  return {
    debut,
    fin,
    precedente: { debut: precDebut < depart ? depart : precDebut, fin: precFin },
  };
}

const JOUR_RE = /^\d{4}-\d{2}-\d{2}$/;

export function estJour(v: unknown): v is string {
  if (typeof v !== "string" || !JOUR_RE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Les jours de `debut` a `fin` compris. */
export function joursEntre(debut: string, fin: string): string[] {
  const jours: string[] = [];
  for (let j = debut; j <= fin && jours.length < 20000; j = moroccoDateShift(j, 1)) {
    jours.push(j);
  }
  return jours;
}

/** Nombre de jours de `debut` a `fin` compris. */
export function dureeJours(debut: string, fin: string): number {
  const t = (j: string) => {
    const [y, m, d] = j.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(fin) - t(debut)) / 86_400_000) + 1;
}

/** Le lundi et le dimanche de la semaine d'un jour. */
export function semaineDe(jour: string): { debut: string; fin: string } {
  const [y, m, d] = jour.split("-").map(Number);
  // getUTCDay : 0 dimanche, 1 lundi... Le dimanche ferme la semaine.
  const rang = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const debut = moroccoDateShift(jour, -rang);
  return { debut, fin: moroccoDateShift(debut, 6) };
}

function joursDuMois(jour: string): number {
  const [y, m] = jour.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Partage un montant en `n` parts au centime pres.
 *
 * Diviser 1 000 MAD par 7 donne une suite infinie : en arrondissant
 * chaque part, la semaine ne redonnerait plus 1 000. On travaille en
 * centimes, et les centimes qui restent vont aux premiers jours : la
 * somme des parts est toujours exactement le montant saisi.
 */
export function partsEnCentimes(montant: number, n: number): number[] {
  if (n <= 0) return [];
  const total = Math.round(montant * 100);
  const base = Math.floor(total / n);
  const reste = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < reste ? 1 : 0));
}

/** Les montants tries : "depuis toujours" d'abord, puis par date. */
function tries(montants: Montant[]): Montant[] {
  return [...montants].sort((a, b) => {
    if (a.depuis === b.depuis) return 0;
    if (a.depuis === null) return -1;
    if (b.depuis === null) return 1;
    return a.depuis < b.depuis ? -1 : 1;
  });
}

/** Le montant d'une charge en vigueur un jour donne ; null s'il n'y en a pas. */
export function montantEnVigueur(montants: Montant[], jour: string): number | null {
  let trouve: number | null = null;
  for (const m of tries(montants)) {
    if (m.depuis === null || m.depuis <= jour) trouve = m.montant;
  }
  return trouve;
}

/**
 * La liste des montants apres un changement.
 *
 * - "historique" : un seul montant, valable depuis toujours. C'est aussi
 *   ce que devient la toute premiere valeur saisie, quel que soit le
 *   choix : il n'y a pas encore d'ancien montant a conserver.
 * - "depuis" : le nouveau montant vaut a partir de `depuis`, les jours
 *   precedents gardent l'ancien. Un montant deja pose a ce meme jour
 *   est remplace.
 */
export function appliquerMontant(
  montants: Montant[],
  montant: number,
  mode: "historique" | "depuis",
  depuis?: string
): Montant[] {
  if (mode === "historique" || montants.length === 0 || !depuis) {
    return [{ montant, depuis: null }];
  }
  return tries([...montants.filter((m) => m.depuis !== depuis), { montant, depuis }]);
}

/**
 * Les saisies d'Ad Spend qui couvrent deja un des jours d'une nouvelle
 * saisie, sur la meme plateforme. Les compter toutes les deux doublerait
 * la depense de ces jours.
 */
export function conflitsPub(
  nouvelle: Pick<Depense, "type" | "plateforme" | "debut" | "fin" | "projetId">,
  existantes: Depense[],
  ignorer?: string
): Depense[] {
  if (nouvelle.type !== "pub") return [];
  return existantes.filter(
    (d) =>
      d.id !== ignorer &&
      d.type === "pub" &&
      d.plateforme === nouvelle.plateforme &&
      // Deux boutiques ont chacune leurs campagnes sur la meme plateforme.
      (d.projetId ?? null) === (nouvelle.projetId ?? null) &&
      d.debut <= nouvelle.fin &&
      d.fin >= nouvelle.debut
  );
}

/** La part d'une depense pour chacun de ses jours, en centimes. */
export function partsDepense(d: Depense): Map<string, number> {
  const jours = joursEntre(d.debut, d.fin);
  const parts = partsEnCentimes(d.montant, jours.length);
  return new Map(jours.map((j, i) => [j, parts[i]]));
}

export type Segment = { nombre: number; montant: number };

export type LigneCharge = {
  id: string;
  nom: string;
  base: Base;
  total: number;
  /** Le detail : tant de commandes a tel montant, un groupe par montant. */
  segments: Segment[];
  nonRenseignee: boolean;
};

export type JourCalcule = Jour & {
  charges: Record<string, number>;
  adSpend: number;
  autres: number;
  totalCharges: number;
  profit: number;
};

export type Calcul = {
  totaux: Omit<Jour, "jour">;
  lignes: LigneCharge[];
  adSpend: number;
  autres: number;
  /** Ad Spend par plateforme, sur la periode. */
  pubParPlateforme: Partial<Record<Plateforme, number>>;
  /** Autres frais par libelle. */
  autresParLibelle: Record<string, number>;
  totalCharges: number;
  profit: number;
  profitParLivree: number | null;
  roas: number | null;
  /** En pourcentage. */
  roi: number | null;
  cpl: number | null;
  pubParLivree: number | null;
  /** Arrondis comme dans la partie Confirmation. */
  tauxConfirmation: number | null;
  /** Le taux final Speedaf : livrees / (livrees + retours). */
  tauxLivraison: number | null;
  parJour: JourCalcule[];
  /** Jours avec des commandes mais aucune depense pub saisie. */
  joursSansPub: string[];
  chargesNonRenseignees: string[];
};

const div = (a: number, b: number) => (b > 0 ? a / b : null);
const taux = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);

function nombreDeBase(j: Omit<Jour, "jour">, base: Exclude<Base, "fixe">): number {
  switch (base) {
    case "lead":
      return j.leads;
    case "confirmee":
      return j.confirmees;
    case "livree":
      return j.livrees;
    case "retournee":
      return j.retournees;
  }
}

/**
 * Le profit d'une periode.
 *
 * Chaque charge unitaire vaut, jour par jour, le nombre de commandes de
 * sa base creees ce jour-la multiplie par le montant en vigueur ce
 * jour-la. Une charge fixe mensuelle se repartit sur les jours de son
 * mois. Les depenses (Ad Spend, autres) se repartissent sur les jours
 * qu'elles couvrent ; seuls ceux de la periode comptent.
 */
export function calculer(
  jours: Jour[],
  charges: Charge[],
  depenses: Depense[],
  debut: string,
  fin: string
): Calcul {
  const parJourBrut = new Map(jours.map((j) => [j.jour, j]));
  const actives = charges
    .filter((c) => c.active)
    .sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom));

  // Depenses, en centimes par jour.
  const pubJour = new Map<string, number>();
  const autresJour = new Map<string, number>();
  const pubPlateforme = new Map<Plateforme, number>();
  const autresLibelle = new Map<string, number>();
  for (const d of depenses) {
    for (const [jour, c] of partsDepense(d)) {
      if (jour < debut || jour > fin) continue;
      if (d.type === "pub") {
        pubJour.set(jour, (pubJour.get(jour) ?? 0) + c);
        const p = d.plateforme ?? "autre";
        pubPlateforme.set(p, (pubPlateforme.get(p) ?? 0) + c);
      } else {
        autresJour.set(jour, (autresJour.get(jour) ?? 0) + c);
        const l = d.libelle?.trim() || "Autres";
        autresLibelle.set(l, (autresLibelle.get(l) ?? 0) + c);
      }
    }
  }

  const segments = new Map<string, Map<number, number>>();
  const totalParCharge = new Map<string, number>();
  const totaux = { ...JOUR_VIDE };
  const parJour: JourCalcule[] = [];
  const joursSansPub: string[] = [];

  for (const jour of joursEntre(debut, fin)) {
    const brut = parJourBrut.get(jour) ?? { jour, ...JOUR_VIDE };
    for (const k of Object.keys(JOUR_VIDE) as (keyof typeof JOUR_VIDE)[]) {
      totaux[k] += brut[k];
    }

    const chargesJour: Record<string, number> = {};
    let total = 0;
    for (const c of actives) {
      const m = montantEnVigueur(c.montants, jour);
      let valeur = 0;
      let nombre = 0;
      if (m !== null) {
        if (c.base === "fixe") {
          const [, , jj] = jour.split("-").map(Number);
          valeur = partsEnCentimes(m, joursDuMois(jour))[jj - 1] / 100;
          nombre = 1;
        } else {
          nombre = nombreDeBase(brut, c.base);
          valeur = nombre * m;
        }
        const seg = segments.get(c.id) ?? new Map<number, number>();
        seg.set(m, (seg.get(m) ?? 0) + nombre);
        segments.set(c.id, seg);
      }
      chargesJour[c.id] = valeur;
      totalParCharge.set(c.id, (totalParCharge.get(c.id) ?? 0) + valeur);
      total += valeur;
    }

    const adSpend = (pubJour.get(jour) ?? 0) / 100;
    const autres = (autresJour.get(jour) ?? 0) / 100;
    total += adSpend + autres;
    if (brut.leads > 0 && adSpend === 0) joursSansPub.push(jour);

    parJour.push({
      ...brut,
      jour,
      charges: chargesJour,
      adSpend,
      autres,
      totalCharges: total,
      profit: brut.ca - total,
    });
  }

  const lignes: LigneCharge[] = actives.map((c) => ({
    id: c.id,
    nom: c.nom,
    base: c.base,
    total: arrondi(totalParCharge.get(c.id) ?? 0),
    segments: [...(segments.get(c.id) ?? new Map<number, number>())]
      .map(([montant, nombre]) => ({ nombre, montant }))
      .sort((a, b) => b.nombre - a.nombre),
    nonRenseignee: c.montants.length === 0,
  }));

  const somme = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + v, 0) / 100;
  const adSpend = somme(pubJour);
  const autres = somme(autresJour);
  const totalCharges = arrondi(lignes.reduce((s, l) => s + l.total, 0) + adSpend + autres);
  const ca = arrondi(totaux.ca);
  const profit = arrondi(ca - totalCharges);

  return {
    totaux: { ...totaux, ca },
    lignes,
    adSpend,
    autres,
    pubParPlateforme: Object.fromEntries(
      [...pubPlateforme].map(([p, c]) => [p, c / 100])
    ) as Partial<Record<Plateforme, number>>,
    autresParLibelle: Object.fromEntries([...autresLibelle].map(([l, c]) => [l, c / 100])),
    totalCharges,
    profit,
    profitParLivree: div(profit, totaux.livrees),
    roas: div(ca, adSpend),
    roi: totalCharges > 0 ? (profit / totalCharges) * 100 : null,
    cpl: div(adSpend, totaux.leads),
    pubParLivree: div(adSpend, totaux.livrees),
    tauxConfirmation: taux(totaux.confirmees, totaux.leads),
    tauxLivraison: taux(totaux.speedafLivrees, totaux.speedafLivrees + totaux.speedafRetournees),
    parJour,
    joursSansPub,
    chargesNonRenseignees: lignes.filter((l) => l.nonRenseignee).map((l) => l.nom),
  };
}

/** Au centime : des produits comme 215 x 0,1 ne tombent pas juste en flottant. */
function arrondi(n: number): number {
  return Math.round(n * 100) / 100;
}

export type Groupement = "jour" | "semaine" | "mois" | "annee";

/** La cle du groupe d'un jour : le jour, le lundi, "AAAA-MM" ou "AAAA". */
export function cleGroupe(jour: string, g: Groupement): string {
  if (g === "semaine") return semaineDe(jour).debut;
  if (g === "mois") return jour.slice(0, 7);
  if (g === "annee") return jour.slice(0, 4);
  return jour;
}

/** Les jours calcules, additionnes par jour, semaine, mois ou annee. */
export function regrouper(parJour: JourCalcule[], g: Groupement): JourCalcule[] {
  const groupes = new Map<string, JourCalcule>();
  for (const j of parJour) {
    const cle = cleGroupe(j.jour, g);
    const g0 = groupes.get(cle);
    if (!g0) {
      groupes.set(cle, { ...j, jour: cle, charges: { ...j.charges } });
      continue;
    }
    for (const k of Object.keys(JOUR_VIDE) as (keyof typeof JOUR_VIDE)[]) g0[k] += j[k];
    for (const [id, v] of Object.entries(j.charges)) g0.charges[id] = (g0.charges[id] ?? 0) + v;
    g0.adSpend += j.adSpend;
    g0.autres += j.autres;
    g0.totalCharges += j.totalCharges;
    g0.profit += j.profit;
  }
  return [...groupes.values()];
}

/** Variation en pourcentage par rapport a la periode precedente ; null sans base. */
export function evolution(actuel: number | null, precedent: number | null): number | null {
  if (actuel === null || precedent === null || precedent === 0) return null;
  return ((actuel - precedent) / Math.abs(precedent)) * 100;
}
