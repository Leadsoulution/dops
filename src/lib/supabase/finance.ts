import "server-only";
import { getSupabaseServerClient } from "./server";
import { fetchAll } from "./page";
import { resolveAttribution } from "./attribution";
import { STATUS_FIELD } from "./agent-stats";
import { adPlatformOf } from "@/lib/ad-platform";
import { amountValue, roundToTen } from "@/lib/amount";
import { carrierOfLead } from "@/lib/carriers/registry";
import { CONFIRMED, NOT_A_PROSPECT, devenirColis } from "@/lib/confirmation-regles";
import { moroccoDate, moroccoSpan } from "@/lib/morocco-day";
import {
  appliquerMontant,
  conflitsPub,
  bornesFinance,
  JOUR_VIDE,
  type Base,
  type Charge,
  type Depense,
  type Jour,
  type Montant,
  type Plateforme,
} from "@/lib/finance/profit";

/**
 * Les donnees de la page Finance, lues et agregees cote serveur.
 *
 * Les commandes ne quittent pas le serveur : le navigateur recoit des
 * comptes par jour et des totaux par produit, source, ville et agent.
 * Les regles de comptage sont celles de la partie Confirmation
 * (`confirmation-regles.ts`), pas une copie.
 */

/** Refus lisible : une saisie invalide ou un doublon. */
export class RefusFinance extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly details?: unknown
  ) {
    super(message);
  }
}

type LeadRow = {
  id: string;
  reference: string;
  status: string;
  created_at: string;
  tracking_number: string | null;
  delivery_status_code: string | null;
  carrier: string | null;
  amount: string | null;
  product_name: string | null;
  utm_source: string | null;
  ville: string | null;
};

export type Groupe = {
  nom: string;
  commandes: number;
  confirmees: number;
  livrees: number;
  speedafExpediees: number;
  speedafLivrees: number;
  speedafRetournees: number;
  ca: number;
};

export type Resume = {
  debut: string;
  fin: string;
  precedente: { debut: string; fin: string };
  jours: Jour[];
  joursPrecedents: Jour[];
  parProduit: Groupe[];
  parSource: Groupe[];
  parVille: Groupe[];
  parAgent: Groupe[];
  /** Commandes livrees de la periode dont le montant est 0 MAD. */
  livreesSansMontant: string[];
  charges: Charge[];
  depenses: Depense[];
};

/**
 * Le montant d'une commande, tel que l'application l'affiche et que le
 * livreur l'encaisse : arrondi a la dizaine (voir `amount.ts`).
 */
function montantCommande(amount: string | null): number {
  const v = amountValue(amount ?? undefined);
  return v === undefined ? 0 : roundToTen(v);
}

const jourDe = (iso: string) => moroccoDate(new Date(iso));

export async function lireResume(
  fromDay?: string,
  toDay?: string,
  /** Les projets a compter ; `null` : tous. */
  projets: string[] | null = null
): Promise<Resume> {
  const supabase = getSupabaseServerClient();
  // Rien avant FINANCE_DEBUT ; "Maximum" part de ce jour-la.
  const { debut, fin, precedente } = bornesFinance(fromDay, toDay ?? moroccoDate());

  const tout = moroccoSpan(
    precedente.debut <= precedente.fin ? precedente.debut : debut,
    fin
  );
  const courante = moroccoSpan(debut, fin);

  const [leads, charges, depenses, profilsRes, evenements] = await Promise.all([
    fetchAll<LeadRow>(() => {
      const requete = supabase
        .from("leads")
        .select(
          "id,reference,status,created_at,tracking_number,delivery_status_code,carrier,amount,product_name,utm_source,ville"
        )
        .gte("created_at", tout.from)
        .lte("created_at", tout.to)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });
      return projets === null ? requete : requete.in("project_id", projets);
    }),
    lireCharges(),
    lireDepenses(projets),
    supabase.from("profiles").select("id,name,role"),
    // Le journal des statuts sert a rattacher chaque commande a un
    // agent. Un geste est toujours posterieur a la creation de la
    // commande : on ne lit qu'a partir du debut de la periode.
    fetchAll<{
      lead_id: string;
      actor_id: string | null;
      new_value: string | null;
      created_at: string;
    }>(() =>
      supabase
        .from("lead_events")
        .select("lead_id,actor_id,new_value,created_at")
        .eq("field", STATUS_FIELD)
        .gte("created_at", courante.from)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
    ),
  ]);
  if (profilsRes.error) throw new Error(profilsRes.error.message);

  const joursCourants = new Map<string, Jour>();
  const joursPrec = new Map<string, Jour>();
  const livreesSansMontant: string[] = [];
  const courantes: (LeadRow & { jour: string })[] = [];

  for (const lead of leads) {
    const jour = jourDe(lead.created_at);
    const dansCourante = jour >= debut && jour <= fin;
    const dansPrec = jour >= precedente.debut && jour <= precedente.fin;
    if (!dansCourante && !dansPrec) continue;
    const table = dansCourante ? joursCourants : joursPrec;
    const j = table.get(jour) ?? { jour, ...JOUR_VIDE };
    table.set(jour, j);
    compter(j, lead);
    if (dansCourante) {
      courantes.push({ ...lead, jour });
      if (devenirColis(lead) === "livre" && montantCommande(lead.amount) === 0) {
        livreesSansMontant.push(lead.reference);
      }
    }
  }

  // Agent : celui qui a confirme la commande, sinon le dernier a avoir
  // change son statut. Les gestes d'un administrateur reviennent a
  // l'agent de la commande, comme dans la partie Confirmation.
  const profils = (profilsRes.data ?? []) as { id: string; name: string; role: string }[];
  const adminIds = new Set(profils.filter((p) => p.role === "Admin").map((p) => p.id));
  const agentIds = new Set(profils.filter((p) => p.role !== "Admin").map((p) => p.id));
  const nomDe = new Map(profils.map((p) => [p.id, p.name]));
  const idsCourants = new Set(courantes.map((l) => l.id));
  const evts = evenements.filter((e) => idsCourants.has(e.lead_id));
  const attribution = resolveAttribution(evts, adminIds, agentIds);
  const agentConfirme = new Map<string, string>();
  const agentDernier = new Map<string, string>();
  for (const e of evts) {
    const qui = attribution.get(e);
    if (!qui || !agentIds.has(qui)) continue;
    agentDernier.set(e.lead_id, qui);
    if (e.new_value && CONFIRMED.has(e.new_value)) agentConfirme.set(e.lead_id, qui);
  }

  const agentDe = (l: LeadRow) => {
    const id = (CONFIRMED.has(l.status) && agentConfirme.get(l.id)) || agentDernier.get(l.id);
    return id ? (nomDe.get(id) ?? "Agent supprime") : "Non attribuee";
  };

  return {
    debut,
    fin,
    precedente,
    jours: [...joursCourants.values()].sort((a, b) => (a.jour < b.jour ? -1 : 1)),
    joursPrecedents: [...joursPrec.values()].sort((a, b) => (a.jour < b.jour ? -1 : 1)),
    parProduit: grouper(courantes, (l) => (l.product_name ?? "").trim() || "Sans produit"),
    parSource: grouper(courantes, (l) => adPlatformOf(l.utm_source)?.label ?? "Sans plateforme"),
    parVille: grouper(courantes, (l) => (l.ville ?? "").trim() || "Sans ville", true),
    parAgent: grouper(courantes, agentDe),
    livreesSansMontant,
    charges,
    depenses,
  };
}

/** Ajoute une commande aux comptes de son jour. */
function compter(j: Omit<Jour, "jour">, lead: LeadRow) {
  if (!NOT_A_PROSPECT.has(lead.status)) j.leads += 1;
  const confirmee = CONFIRMED.has(lead.status);
  if (confirmee) j.confirmees += 1;

  const devenir = devenirColis(lead);
  if (devenir === "livre") {
    j.livrees += 1;
    j.ca += montantCommande(lead.amount);
  } else if (devenir === "retour") j.retournees += 1;
  else if (devenir === "en_route") j.enCours += 1;

  // La carte Speedaf de la Confirmation : les confirmees parties chez
  // Speedaf. Une commande sans transporteur y compte pour ForceLog.
  if (confirmee && carrierOfLead(lead.carrier) === "speedaf" && devenir !== "non_expedie") {
    j.speedafExpediees += 1;
    if (devenir === "livre") j.speedafLivrees += 1;
    else if (devenir === "retour") j.speedafRetournees += 1;
  }
}

function grouper(
  leads: LeadRow[],
  cle: (l: LeadRow) => string,
  sansCasse = false
): Groupe[] {
  const groupes = new Map<string, Groupe & { j: Omit<Jour, "jour"> }>();
  for (const l of leads) {
    const nom = cle(l);
    const k = sansCasse ? nom.toLowerCase() : nom;
    const g = groupes.get(k) ?? {
      nom,
      commandes: 0,
      confirmees: 0,
      livrees: 0,
      speedafExpediees: 0,
      speedafLivrees: 0,
      speedafRetournees: 0,
      ca: 0,
      j: { ...JOUR_VIDE },
    };
    groupes.set(k, g);
    compter(g.j, l);
  }
  return [...groupes.values()]
    .map(({ nom, j }) => ({
      nom,
      commandes: j.leads,
      confirmees: j.confirmees,
      livrees: j.livrees,
      speedafExpediees: j.speedafExpediees,
      speedafLivrees: j.speedafLivrees,
      speedafRetournees: j.speedafRetournees,
      ca: j.ca,
    }))
    .sort((a, b) => b.commandes - a.commandes || b.ca - a.ca);
}

// ─── Charges ───────────────────────────────────────────────────────

type ChargeRow = { id: string; nom: string; base: Base; active: boolean; ordre: number };
type MontantRow = { charge_id: string; montant: number | string; depuis: string | null };

export async function lireCharges(): Promise<Charge[]> {
  const supabase = getSupabaseServerClient();
  const [c, m] = await Promise.all([
    supabase
      .from("finance_charges")
      .select("id,nom,base,active,ordre")
      .order("ordre")
      .order("created_at"),
    supabase
      .from("finance_charge_montants")
      .select("charge_id,montant,depuis")
      .order("depuis", { ascending: true, nullsFirst: true }),
  ]);
  if (c.error) throw new Error(c.error.message);
  if (m.error) throw new Error(m.error.message);
  const parCharge = new Map<string, Montant[]>();
  for (const r of (m.data ?? []) as MontantRow[]) {
    const liste = parCharge.get(r.charge_id) ?? [];
    liste.push({ montant: Number(r.montant), depuis: r.depuis });
    parCharge.set(r.charge_id, liste);
  }
  return ((c.data ?? []) as ChargeRow[]).map((r) => ({
    ...r,
    montants: parCharge.get(r.id) ?? [],
  }));
}

export async function creerCharge(nom: string, base: Base, montant: number | null) {
  const supabase = getSupabaseServerClient();
  const existantes = await lireCharges();
  const ordre = Math.max(0, ...existantes.map((c) => c.ordre)) + 1;
  const { data, error } = await supabase
    .from("finance_charges")
    .insert({ nom, base, ordre })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  if (montant !== null) {
    await ecrireMontants(data.id as string, [{ montant, depuis: null }]);
  }
}

export async function modifierCharge(
  id: string,
  champs: { nom?: string; base?: Base; active?: boolean }
) {
  const { error } = await getSupabaseServerClient()
    .from("finance_charges")
    .update(champs)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function supprimerCharge(id: string) {
  const { error } = await getSupabaseServerClient()
    .from("finance_charges")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Enregistre un nouveau montant, "a partir d'une date" ou pour tout l'historique. */
export async function changerMontant(
  id: string,
  montant: number,
  mode: "historique" | "depuis",
  depuis?: string
) {
  const charge = (await lireCharges()).find((c) => c.id === id);
  if (!charge) throw new RefusFinance("Charge introuvable.", 404);
  await ecrireMontants(id, appliquerMontant(charge.montants, montant, mode, depuis));
}

/**
 * Remplace les montants d'une charge.
 *
 * Les nouveaux sont inseres avant que les anciens soient retires : si
 * l'insertion echoue, la charge garde ses montants plutot que de se
 * retrouver vide.
 */
async function ecrireMontants(id: string, montants: Montant[]) {
  const supabase = getSupabaseServerClient();
  const { data: anciens, error: e1 } = await supabase
    .from("finance_charge_montants")
    .select("id")
    .eq("charge_id", id);
  if (e1) throw new Error(e1.message);
  const { error: e2 } = await supabase
    .from("finance_charge_montants")
    .insert(montants.map((m) => ({ charge_id: id, montant: m.montant, depuis: m.depuis })));
  if (e2) throw new Error(e2.message);
  const ids = (anciens ?? []).map((r) => r.id as string);
  if (ids.length) {
    const { error: e3 } = await supabase.from("finance_charge_montants").delete().in("id", ids);
    if (e3) throw new Error(e3.message);
  }
}

// ─── Depenses ──────────────────────────────────────────────────────

type DepenseRow = Omit<Depense, "montant" | "projetId"> & { montant: number | string; project_id: string | null };

/** Les depenses des projets donnes ; `null` : toutes. */
export async function lireDepenses(projets: string[] | null = null): Promise<Depense[]> {
  let requete = getSupabaseServerClient()
    .from("finance_depenses")
    .select("id,type,plateforme,libelle,montant,debut,fin,note,project_id")
    .order("debut", { ascending: false })
    .order("created_at", { ascending: false });
  if (projets !== null) requete = requete.in("project_id", projets);
  const { data, error } = await requete;
  if (error) throw new Error(error.message);
  return ((data ?? []) as DepenseRow[]).map(({ project_id, ...d }) => ({
    ...d,
    montant: Number(d.montant),
    projetId: project_id,
  }));
}

export type SaisieDepense = {
  type: "pub" | "autre";
  plateforme: Plateforme | null;
  libelle: string | null;
  montant: number;
  debut: string;
  fin: string;
  note: string | null;
  projetId: string | null;
};

/**
 * Enregistre une depense, nouvelle (`id` absent) ou modifiee.
 *
 * Une saisie d'Ad Spend qui recouvre des jours deja saisis pour la meme
 * plateforme est refusee (409, avec les saisies en cause) tant que
 * `remplacer` n'est pas demande. Avec `remplacer`, la nouvelle saisie
 * est ecrite d'abord, puis les anciennes retirees : jamais deux
 * montants pour le meme jour, et jamais aucun si l'ecriture echoue.
 */
export async function enregistrerDepense(
  saisie: SaisieDepense,
  createdBy: string,
  options: { id?: string; remplacer?: boolean }
) {
  const supabase = getSupabaseServerClient();
  const conflits = conflitsPub(saisie, await lireDepenses(), options.id);
  const { projetId, ...reste } = saisie;
  const ligne = { ...reste, project_id: projetId };
  if (conflits.length && !options.remplacer) {
    throw new RefusFinance("Des jours sont deja saisis pour cette plateforme.", 409, conflits);
  }

  if (options.id) {
    const { error } = await supabase.from("finance_depenses").update(ligne).eq("id", options.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from("finance_depenses")
      .insert({ ...ligne, created_by: createdBy });
    if (error) throw new Error(error.message);
  }

  if (conflits.length) {
    const { error } = await supabase
      .from("finance_depenses")
      .delete()
      .in(
        "id",
        conflits.map((c) => c.id)
      );
    if (error) throw new Error(error.message);
  }
}

export async function supprimerDepense(id: string) {
  const { error } = await getSupabaseServerClient()
    .from("finance_depenses")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
}
