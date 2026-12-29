import "server-only";
import { getSupabaseServerClient } from "./server";
import { resolveAttribution } from "./attribution";
import { fetchAll } from "./page";
import { imageOfOrder, productImageIndex } from "@/lib/product-image";
import { getIntegrationSettings } from "./integrations";
import { restreindre, type Portee } from "./portee";

/**
 * Paiement des agents de confirmation.
 *
 * L'equipe est payee a la commande livree : une somme fixe par colis
 * remis au client. On ne paie donc ni une confirmation qui n'aboutit
 * pas, ni un colis retourne — seul compte ce qui est arrive.
 *
 * L'agent credite est celui a qui revient la confirmation, avec la meme
 * regle que les statistiques : un administrateur qui rectifie un statut
 * ne se paie pas a la place de l'agent qui a passe l'appel.
 */

/** Tarif par defaut, en dirhams, modifiable dans l'ecran. */
export const DEFAULT_RATE = 11;

const SETTINGS_ID = "confirmation-payment";
const DELIVERED = "DELIVERED";
const CONFIRMED = new Set(["Confirme", "EXPIDER"]);
const STATUS_FIELD = "Statut de confirmation";

export type PayableOrder = {
  id: string;
  reference: string;
  client: string;
  productName: string;
  /** Initiales du produit, quand il n'a pas de photo. */
  productLabel: string;
  productImage?: string;
  trackingNumber: string;
  deliveryStatus: string;
  deliveryDate: string;
  amount: string;
  ville?: string;
  /** Agent a payer, ou vide si la commande n'a pu etre rattachee. */
  agent: string;
  /**
   * Qui a confirme, pour l'affichage seul.
   *
   * L'agent quand il y en a un, sinon l'auteur reel du geste — souvent
   * un administrateur. Volontairement separe de `agent` : faire
   * apparaitre un administrateur dans la colonne ne doit pas le faire
   * entrer dans les sommes dues.
   */
  confirmedBy: string;
  paid: boolean;
  /** Somme reellement versee, figee au paiement. */
  paidAmount?: number;
  paidAt?: string;
  paidBy?: string;
};

export type AgentTotal = {
  agent: string;
  delivered: number;
  paid: number;
  unpaid: number;
  /** Deja verse, au tarif en vigueur au moment de chaque paiement. */
  paidAmount: number;
  /** Reste du, au tarif actuel. */
  dueAmount: number;
};

/**
 * Un versement : toutes les commandes marquees payees d'un meme geste
 * portent le meme horodatage, ce qui suffit a les regrouper sans table
 * supplementaire.
 */
export type PaymentBatch = {
  paidAt: string;
  paidBy: string;
  count: number;
  amount: number;
  agents: string[];
  references: string[];
};

export type PaymentReport = {
  rate: number;
  orders: PayableOrder[];
  totals: AgentTotal[];
  /** Livraisons par jour, pour la courbe. */
  daily: { date: string; delivered: number; amount: number }[];
  /** Versements passes, du plus recent au plus ancien. */
  payments: PaymentBatch[];
};

export async function getPaymentRate(): Promise<number> {
  const settings = await getIntegrationSettings<{ rate: string }>(SETTINGS_ID);
  const value = Number(settings.rate);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_RATE;
}

type LeadRow = {
  id: string;
  reference: string;
  client: string;
  product_name: string | null;
  product_label: string | null;
  stock_items: string | null;
  ville: string | null;
  amount: string | null;
  assigned_to: string | null;
  tracking_number: string | null;
  delivery_status: string | null;
  delivery_status_code: string | null;
  delivery_date: string | null;
  confirmation_paid_at: string | null;
  confirmation_paid_amount: number | string | null;
  confirmation_paid_by: string | null;
};

type EventRow = {
  lead_id: string;
  actor_id: string | null;
  actor_name: string;
  field: string;
  new_value: string | null;
  created_at: string;
};

export async function getPaymentReport(
  from?: string,
  to?: string,
  pourAgent: Portee = null
): Promise<PaymentReport> {
  const supabase = getSupabaseServerClient();

  const [rate, leadRows, profilesRes, productsRes, events] = await Promise.all([
    getPaymentRate(),
    // Meme cloison que partout : une agente verifie ce qui lui est du,
    // pas ce que l'equipe a gagne.
    fetchAll<LeadRow>(() => {
      const requete = supabase
        .from("leads")
        .select(
          "id,reference,client,product_name,product_label,stock_items,ville,amount,assigned_to,tracking_number,delivery_status,delivery_status_code,delivery_date,confirmation_paid_at,confirmation_paid_amount,confirmation_paid_by"
        )
        .eq("delivery_status_code", DELIVERED);
      return restreindre(requete, pourAgent);
    }),
    supabase.from("profiles").select("id,name,role,robot"),
    supabase
      .from("products")
      .select("name,image,forcelog_ref")
      .not("image", "is", null),
    fetchAll<EventRow>(() =>
      supabase
        .from("lead_events")
        .select("lead_id,actor_id,actor_name,field,new_value,created_at")
        .order("created_at", { ascending: true })
    ),
  ]);

  if (profilesRes.error) throw new Error(profilesRes.error.message);

  // La photo du produit : une ligne de paiement se reconnait mieux a
  // l'image qu'a une reference. Rapprochee par le code article preleve,
  // comme ailleurs — le nom ne designe pas un produit.
  const photos = productImageIndex(
    ((productsRes.data ?? []) as {
      name: string;
      image: string;
      forcelog_ref: string | null;
    }[]).map((p) => ({
      name: p.name,
      image: p.image,
      forcelogRef: p.forcelog_ref ?? undefined,
    }))
  );

  const profiles = (profilesRes.data ?? []) as {
    id: string;
    name: string;
    role: string;
    robot: boolean | null;
  }[];
  const adminIds = new Set(
    profiles.filter((p) => p.role === "Admin").map((p) => p.id)
  );
  // Le robot WhatsApp confirme au nom de l'agente de la commande : il
  // n'est pas une agente qu'on paie, ni un geste a qui rendre ceux des
  // administrateurs.
  const agents = profiles.filter((p) => p.role !== "Admin" && !p.robot);
  const agentIds = new Set(agents.map((p) => p.id));
  const nomsAgents = new Set(agents.map((p) => p.name));
  const nameById = new Map(profiles.map((p) => [p.id, p.name]));

  const attribution = resolveAttribution(events, adminIds, agentIds);

  /*
   * Qui a confirme chaque commande : c'est ce geste-la qui se paie, pas
   * la derniere main passee sur la ligne.
   *
   * Deux niveaux, et le second manquait. L'agent credite d'abord —
   * c'est lui qu'on paie. A defaut, l'auteur reel du geste : plus de
   * cent commandes livrees affichaient "Non attribuee" parce qu'un
   * administrateur les avait confirmees sans qu'aucun agent n'y
   * touche. La colonne ne disait alors pas "personne", elle disait
   * "je ne sais pas", ce qui n'aide ni a payer ni a verifier.
   *
   * Un nom d'administrateur n'ouvre droit a rien : il ne va que dans
   * `confirmedBy`, jamais dans `agent`, et les sommes dues se calculent
   * sur `agent` seul. Voir qui a confirme est precisement ce qui
   * permet de ne pas payer par erreur.
   */
  const agentByLead = new Map<string, string | null>();
  const authorByLead = new Map<string, string>();
  for (const event of events) {
    if (event.field !== STATUS_FIELD) continue;
    if (!event.new_value || !CONFIRMED.has(event.new_value)) continue;
    const credited = attribution.get(event);
    // Une agente identifiee, ou personne : le robot WhatsApp, ou un
    // administrateur qu'aucune agente ne relie a la commande.
    agentByLead.set(
      event.lead_id,
      credited && agentIds.has(credited) ? (nameById.get(credited) ?? null) : null
    );
    const auteur =
      (event.actor_id ? nameById.get(event.actor_id) : null) ??
      event.actor_name ??
      "";
    if (auteur) authorByLead.set(event.lead_id, auteur);
  }

  const leads = leadRows;

  /*
   * L'agente payee. Celle qui a confirme ; sinon — le robot WhatsApp a
   * confirme a sa place, ou un administrateur sans trace d'agente —
   * celle a qui la commande est assignee : c'est son client que le
   * robot a relance, son travail qui aboutit.
   */
  const agentPaye = (lead: LeadRow): string =>
    agentByLead.get(lead.id) ??
    (lead.assigned_to && nomsAgents.has(lead.assigned_to) ? lead.assigned_to : "");

  const orders: PayableOrder[] = leads
    .filter((lead) => withinPeriod(lead.delivery_date, from, to))
    .map((lead) => ({
      id: lead.id,
      reference: lead.reference,
      client: lead.client,
      productName: lead.product_name ?? "",
      productLabel: lead.product_label ?? "",
      productImage: imageOfOrder(photos, {
        productName: lead.product_name,
        stockItems: lead.stock_items,
      }),
      trackingNumber: lead.tracking_number ?? "",
      deliveryStatus: lead.delivery_status ?? "Livre",
      deliveryDate: lead.delivery_date ?? "",
      amount: lead.amount ?? "",
      ville: lead.ville ?? undefined,
      agent: agentPaye(lead),
      confirmedBy: agentPaye(lead) || authorByLead.get(lead.id) || "",
      paid: Boolean(lead.confirmation_paid_at),
      paidAmount:
        lead.confirmation_paid_amount === null
          ? undefined
          : Number(lead.confirmation_paid_amount),
      paidAt: lead.confirmation_paid_at ?? undefined,
      paidBy: lead.confirmation_paid_by ?? undefined,
    }))
    // La plus recente livraison en tete : c'est celle qu'on vient payer.
    .sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate));

  const byAgent = new Map<string, AgentTotal>();
  for (const order of orders) {
    const key = order.agent || "Non attribuee";
    const total =
      byAgent.get(key) ??
      { agent: key, delivered: 0, paid: 0, unpaid: 0, paidAmount: 0, dueAmount: 0 };
    total.delivered += 1;
    if (order.paid) {
      total.paid += 1;
      total.paidAmount += order.paidAmount ?? 0;
    } else {
      total.unpaid += 1;
      total.dueAmount += rate;
    }
    byAgent.set(key, total);
  }

  // Livraisons par jour : la courbe montre le rythme, pas seulement le
  // total, et c'est le rythme qui dit si le mois sera lourd a payer.
  const perDay = new Map<string, { delivered: number; amount: number }>();
  for (const order of orders) {
    const day = order.deliveryDate.slice(0, 10);
    if (!day) continue;
    const entry = perDay.get(day) ?? { delivered: 0, amount: 0 };
    entry.delivered += 1;
    entry.amount += order.paid ? (order.paidAmount ?? 0) : rate;
    perDay.set(day, entry);
  }

  // Les versements, regroupes sur l'horodatage commun d'un meme geste.
  const batches = new Map<string, PaymentBatch>();
  for (const order of orders) {
    if (!order.paid || !order.paidAt) continue;
    const batch =
      batches.get(order.paidAt) ??
      {
        paidAt: order.paidAt,
        paidBy: order.paidBy ?? "",
        count: 0,
        amount: 0,
        agents: [] as string[],
        references: [] as string[],
      };
    batch.count += 1;
    batch.amount += order.paidAmount ?? 0;
    if (order.agent && !batch.agents.includes(order.agent)) {
      batch.agents.push(order.agent);
    }
    batch.references.push(order.reference);
    batches.set(order.paidAt, batch);
  }

  return {
    rate,
    orders,
    payments: [...batches.values()].sort((a, b) =>
      b.paidAt.localeCompare(a.paidAt)
    ),
    totals: [...byAgent.values()].sort((a, b) => b.delivered - a.delivered),
    daily: [...perDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date, ...v })),
  };
}

/**
 * La date de livraison est enregistree en "AAAA-MM-JJ HH:MM", heure du
 * Maroc. Les bornes arrivent en ISO : on compare sur le jour, ce qui
 * suffit pour un ecran de paiement et evite un decalage de fuseau.
 */
function withinPeriod(
  deliveryDate: string | null,
  from?: string,
  to?: string
): boolean {
  if (!deliveryDate) return false;
  const day = deliveryDate.slice(0, 10);
  if (from && day < from.slice(0, 10)) return false;
  if (to && day > to.slice(0, 10)) return false;
  return true;
}
