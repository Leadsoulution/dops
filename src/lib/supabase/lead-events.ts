import "server-only";
import { getSupabaseServerClient } from "./server";
import type { Lead } from "@/components/dashboard/leads-data";
import { emit } from "@/lib/webhooks/send";
import { SUIVI, type ReponseSuivi } from "@/lib/suivi-livraison";

/**
 * Journal des modifications.
 *
 * Seuls les champs qui racontent quelque chose sont suivis : le statut,
 * l'attribution, la livraison, le paiement, le suivi, et les
 * coordonnees du client. Journaliser tout noierait l'essentiel sous des
 * horodatages techniques.
 */

/**
 * `format` traduit la valeur brute pour le journal. Sans lui, le suivi
 * de livraison s'y lirait "pas_interesse" — le code stocke en base,
 * pas le mot que l'equipe emploie.
 */
const TRACKED: {
  key: keyof Lead;
  label: string;
  format?: (valeur: string) => string;
}[] = [
  { key: "status", label: "Statut de confirmation" },
  { key: "assignedTo", label: "Assigne a" },
  { key: "deliveryStatus", label: "Statut livraison" },
  { key: "paymentStatus", label: "Statut paiement" },
  { key: "trackingNumber", label: "Code suivi" },
  { key: "deliveryDate", label: "Date de livraison" },
  { key: "client", label: "Client" },
  { key: "phone", label: "Telephone" },
  { key: "ville", label: "Ville" },
  { key: "adresse", label: "Adresse" },
  { key: "customerNote", label: "Note du client" },
  {
    key: "followupInterest",
    label: "Suivi de livraison",
    format: (v) => SUIVI[v as ReponseSuivi]?.libelle ?? v,
  },
  { key: "followupNote", label: "Note du suivi" },
  { key: "amount", label: "Montant" },
  { key: "productName", label: "Produit" },
];

/** La valeur telle qu'elle doit se lire dans le journal. */
function ecrire(
  champ: (typeof TRACKED)[number],
  valeur: string
): string {
  return champ.format ? champ.format(valeur) : valeur;
}

/** Les statuts d'une commande confirmee. */
const CONFIRMEE = new Set<string>(["Confirme", "EXPIDER"]);

export type LeadEvent = {
  id: string;
  actorName: string;
  field: string;
  oldValue?: string;
  newValue?: string;
  createdAt: string;
};

export type Actor = { name: string; id?: string };

/**
 * Enregistre ce qui a reellement change entre deux etats, et retient le
 * dernier auteur sur la commande.
 *
 * N'echoue jamais : un journal qui tombe ne doit pas empecher une
 * commande d'etre modifiee.
 */
export async function recordLeadChanges(
  before: Lead,
  after: Lead,
  actor: Actor
): Promise<void> {
  const rows = TRACKED.filter((f) => {
    const a = before[f.key] ?? "";
    const b = after[f.key] ?? "";
    return String(a) !== String(b);
  }).map((f) => ({
    lead_id: after.id,
    actor_name: actor.name,
    actor_id: actor.id ?? null,
    field: f.label,
    old_value: before[f.key] ? ecrire(f, String(before[f.key])) : null,
    new_value: after[f.key] ? ecrire(f, String(after[f.key])) : null,
  }));

  if (rows.length === 0) return;

  /*
   * Prevenir l'exterieur de ce qui vient de changer.
   *
   * Le journal detecte deja les champs qui bougent : s'y brancher evite
   * de semer des appels a `emit` dans chaque route, et garantit qu'un
   * changement venu d'ailleurs — la synchronisation du transporteur,
   * par exemple — previent aussi bien qu'un clic d'agent.
   *
   * Les deux evenements sont distingues : un statut de confirmation qui
   * passe a "Confirme" et un colis qui part en livraison n'appellent pas
   * le meme message au client.
   */
  const aChange = (label: string) => rows.some((r) => r.field === label);
  if (aChange("Statut de confirmation")) {
    void emit("lead.status_changed", after, { status: before.status });
  }
  if (aChange("Statut livraison")) {
    void emit("lead.delivery_status_changed", after, {
      deliveryStatus: before.deliveryStatus,
    });
  }

  try {
    const supabase = getSupabaseServerClient();
    await supabase.from("lead_events").insert(rows);

    // Un automate n'a pas de compte et ne prend pas la commande en
    // charge : il ne doit pas s'inscrire comme assigne. La regle vaut ici
    // autant qu'a la creation, et son absence coutait cher — ForceLog
    // remonte un statut de livraison quelques secondes apres chaque
    // confirmation, et effacait l'agent qui venait de confirmer.
    //
    // Le changement reste au journal ci-dessus : savoir que le
    // transporteur a bouge le colis a son interet, se l'entendre
    // attribuer comme assignation n'en a aucun.
    if (!actor.id) return;

    // Qui a confirme : la personne (ou le robot WhatsApp) qui fait passer
    // la commande a Confirme ou EXPIDER. Passer de l'un a l'autre n'est
    // pas une nouvelle confirmation.
    const confirmation =
      CONFIRMEE.has(after.status) && !CONFIRMEE.has(before.status);
    if (confirmation) after.confirmedBy = actor.name;

    await supabase
      .from("leads")
      .update({
        last_modified_by: actor.name,
        last_modified_at: new Date().toISOString(),
        ...(confirmation ? { confirmed_by: actor.name } : {}),
      })
      .eq("id", after.id);
  } catch {
    /* Journal indisponible : la modification reste enregistree. */
  }
}

/** Creation d'une commande : une entree, pour ouvrir son histoire. */
export async function recordLeadCreated(
  leadId: string,
  actor: Actor,
  detail: string
): Promise<void> {
  try {
    const supabase = getSupabaseServerClient();
    await supabase.from("lead_events").insert({
      lead_id: leadId,
      actor_name: actor.name,
      actor_id: actor.id ?? null,
      field: "Creation",
      new_value: detail,
    });

    // Un automate — la boutique, le transporteur, la feuille de calcul —
    // n'a pas de compte et ne prend pas la commande en charge. La
    // creation reste au journal ci-dessus, mais la commande reste libre
    // jusqu'a ce que quelqu'un s'en saisisse.
    if (!actor.id) return;

    await supabase
      .from("leads")
      .update({
        last_modified_by: actor.name,
        last_modified_at: new Date().toISOString(),
      })
      .eq("id", leadId);
  } catch {
    /* Sans consequence sur la commande creee. */
  }
}

export async function listLeadEvents(leadId: string): Promise<LeadEvent[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("lead_events")
    .select("id,actor_name,field,old_value,new_value,created_at")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw new Error(error.message);
  return ((data ?? []) as {
    id: string;
    actor_name: string;
    field: string;
    old_value: string | null;
    new_value: string | null;
    created_at: string;
  }[]).map((row) => ({
    id: row.id,
    actorName: row.actor_name,
    field: row.field,
    oldValue: row.old_value ?? undefined,
    newValue: row.new_value ?? undefined,
    createdAt: row.created_at,
  }));
}
