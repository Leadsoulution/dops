import { getSupabaseServerClient } from "./server";
import { imageOfOrder, productImageIndex } from "@/lib/product-image";
import { getCarrierRouting } from "./carriers";
import { carrierFacturant, carrierOfLead } from "@/lib/carriers/registry";
import { fetchAll } from "./page";
import { restreindre, type Portee } from "./portee";
import { listerProjetsCaches } from "./projets";
import { projetParDefaut, type Projet } from "@/lib/projets";
import { emit } from "@/lib/webhooks/send";
import { cityKey, tariffByCityForm } from "./cities";
import {
  attribuerNouvelleCommande,
  commandeDepuisLead,
} from "./assignation";
import type { Lead, LeadSource, LeadStatus } from "@/components/dashboard/leads-data";

/**
 * Data access for the `leads` table.
 *
 * The database uses snake_case columns while the app's `Lead` type is
 * camelCase, so every read goes through `toLead` and every write through
 * `toRow`. Keeping the mapping here means components keep working with
 * the exact same `Lead` shape they used when the data was static.
 */

type LeadRow = {
  id: string;
  reference: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  product_label: string | null;
  product_name: string | null;
  item_count: number | null;
  client: string;
  phone: string;
  source: string | null;
  assigned_to: string | null;
  amount: string | null;
  status: string;
  shipping: string | null;
  date: string | null;
  ville: string | null;
  tarif: string | null;
  quartier: string | null;
  adresse: string | null;
  tracking_number: string | null;
  tracking_error: string | null;
  delivery_status: string | null;
  delivery_status_code: string | null;
  payment_status: string | null;
  deliverer: string | null;
  deliverer_phone: string | null;
  delivery_date: string | null;
  parcel_type: string | null;
  stock_items: string | null;
  carrier: string | null;
  customer_note: string | null;
  followup_interest: string | null;
  followup_by: string | null;
  followup_at: string | null;
  followup_note: string | null;
  restocked_at: string | null;
  woo_order_id: number | null;
  woo_store: string | null;
  project_id: string | null;
  confirmed_by: string | null;
  last_modified_by: string | null;
  last_modified_at: string | null;
};

function toLead(row: LeadRow, campagnes?: Map<string, string>): Lead {
  return {
    id: row.id,
    reference: row.reference,
    productLabel: row.product_label ?? "",
    productName: row.product_name ?? "",
    itemCount: row.item_count ?? undefined,
    client: row.client,
    phone: row.phone,
    source: (row.source ?? "nouveau") as LeadSource,
    utmSource: row.utm_source ?? undefined,
    campaignName: campagnes?.get(row.utm_campaign ?? "") ?? undefined,
    adName: campagnes?.get(row.utm_content ?? "") ?? undefined,
    utmMedium: row.utm_medium ?? undefined,
    utmCampaign: row.utm_campaign ?? undefined,
    utmContent: row.utm_content ?? undefined,
    assignedTo: row.assigned_to ?? "",
    amount: row.amount ?? "",
    status: row.status as LeadStatus,
    shipping: row.shipping ?? "En attente",
    date: row.date ?? "",
    ville: row.ville ?? undefined,
    tarif: row.tarif ?? undefined,
    quartier: row.quartier ?? undefined,
    adresse: row.adresse ?? undefined,
    trackingNumber: row.tracking_number ?? undefined,
    trackingError: row.tracking_error ?? undefined,
    deliveryStatus: row.delivery_status ?? undefined,
    deliveryStatusCode: row.delivery_status_code ?? undefined,
    paymentStatus: row.payment_status ?? undefined,
    deliverer: row.deliverer ?? undefined,
    delivererPhone: row.deliverer_phone ?? undefined,
    deliveryDate: row.delivery_date ?? undefined,
    parcelType: (row.parcel_type as Lead["parcelType"]) ?? "simple",
    stockItems: row.stock_items ?? undefined,
    carrier: row.carrier ?? undefined,
    customerNote: row.customer_note ?? undefined,
    followupInterest:
      (row.followup_interest as Lead["followupInterest"]) ?? undefined,
    followupBy: row.followup_by ?? undefined,
    followupAt: row.followup_at ?? undefined,
    followupNote: row.followup_note ?? undefined,
    restockedAt: row.restocked_at ?? undefined,
    wooOrderId: row.woo_order_id ?? undefined,
    wooStore: row.woo_store ?? undefined,
    projetId: row.project_id ?? undefined,
    confirmedBy: row.confirmed_by ?? undefined,
    lastModifiedBy: row.last_modified_by ?? undefined,
    lastModifiedAt: row.last_modified_at ?? undefined,
  };
}

/**
 * Traduction vers les colonnes de la table.
 *
 * `undefined` signifie "ne touche pas a ce champ", `null` signifie
 * "efface-le". La distinction compte : elle seule permet de retirer une
 * erreur transporteur devenue caduque.
 *
 * Exportee pour etre testee : cette regle est trop facile a casser par
 * inadvertance pour rester implicite.
 */
export function toRow(lead: Partial<Lead>): Partial<LeadRow> {
  const row: Partial<LeadRow> = {};
  if (lead.reference !== undefined) row.reference = lead.reference;
  if (lead.productLabel !== undefined) row.product_label = lead.productLabel;
  if (lead.productName !== undefined) row.product_name = lead.productName;
  if (lead.itemCount !== undefined) row.item_count = lead.itemCount ?? null;
  if (lead.client !== undefined) row.client = lead.client;
  if (lead.phone !== undefined) row.phone = lead.phone;
  if (lead.source !== undefined) row.source = lead.source;
  if (lead.assignedTo !== undefined) row.assigned_to = lead.assignedTo;
  if (lead.amount !== undefined) row.amount = lead.amount;
  if (lead.status !== undefined) row.status = lead.status;
  if (lead.shipping !== undefined) row.shipping = lead.shipping;
  if (lead.date !== undefined) row.date = lead.date;
  if (lead.ville !== undefined) row.ville = lead.ville ?? null;
  if (lead.tarif !== undefined) row.tarif = lead.tarif ?? null;
  if (lead.quartier !== undefined) row.quartier = lead.quartier ?? null;
  if (lead.adresse !== undefined) row.adresse = lead.adresse ?? null;
  if (lead.trackingNumber !== undefined)
    row.tracking_number = lead.trackingNumber ?? null;
  if (lead.trackingError !== undefined)
    row.tracking_error = lead.trackingError ?? null;
  if (lead.deliveryStatus !== undefined)
    row.delivery_status = lead.deliveryStatus ?? null;
  if (lead.deliveryStatusCode !== undefined)
    row.delivery_status_code = lead.deliveryStatusCode ?? null;
  if (lead.paymentStatus !== undefined)
    row.payment_status = lead.paymentStatus ?? null;
  if (lead.deliverer !== undefined) row.deliverer = lead.deliverer || null;
  if (lead.delivererPhone !== undefined)
    row.deliverer_phone = lead.delivererPhone || null;
  if (lead.deliveryDate !== undefined)
    row.delivery_date = lead.deliveryDate || null;
  if (lead.parcelType !== undefined) row.parcel_type = lead.parcelType;
  if (lead.stockItems !== undefined) row.stock_items = lead.stockItems ?? null;
  if (lead.carrier !== undefined) row.carrier = lead.carrier || null;
  if (lead.customerNote !== undefined)
    row.customer_note = lead.customerNote || null;
  if (lead.followupInterest !== undefined)
    row.followup_interest = lead.followupInterest ?? null;
  if (lead.followupBy !== undefined)
    row.followup_by = lead.followupBy || null;
  if (lead.followupAt !== undefined)
    row.followup_at = lead.followupAt || null;
  if (lead.followupNote !== undefined)
    row.followup_note = lead.followupNote || null;
  if (lead.restockedAt !== undefined)
    row.restocked_at = lead.restockedAt || null;
  if (lead.wooOrderId !== undefined) row.woo_order_id = lead.wooOrderId ?? null;
  if (lead.wooStore !== undefined) row.woo_store = lead.wooStore || null;
  // Vide, la base pose le projet par defaut (a la creation seulement).
  if (lead.projetId) row.project_id = lead.projetId;
  // D'ou vient la commande. La boutique le renseigne elle-meme a
  // l'import ; une commande saisie a la main le tient de l'agent, qui
  // sait par quel canal le client est arrive.
  if (lead.utmSource !== undefined) row.utm_source = lead.utmSource || null;
  return row;
}

const COLUMNS =
  "id,reference,product_label,product_name,item_count,client,phone,source,assigned_to,amount,status,shipping,date,ville,tarif,quartier,adresse,tracking_number,tracking_error,delivery_status,delivery_status_code,payment_status,deliverer,deliverer_phone,delivery_date,parcel_type,stock_items,carrier,customer_note,followup_interest,followup_by,followup_at,followup_note,restocked_at,woo_order_id,woo_store,project_id,utm_source,utm_medium,utm_campaign,utm_content,confirmed_by,last_modified_by,last_modified_at";

export async function listLeads(pourAgent: Portee = null): Promise<Lead[]> {
  const supabase = getSupabaseServerClient();
  // `id` departage les `created_at` identiques : sans lui, deux lignes de
  // meme horodatage ressortent dans un ordre arbitraire, et une ligne
  // modifiee (reecrite en fin de table) se retrouve affichee en dernier.
  // Lecture complete : une lecture simple s'arrete a mille lignes sans
  // le dire, et les commandes au-dela disparaitraient de la liste.
  // Lancee avant la lecture des commandes, attendue apres : les deux
  // requetes ne se doivent rien.
  const campagnesPromise = nomsDesCampagnes();
  // Le nom et la couleur du projet de chaque commande. Illisibles, la
  // liste s'affiche quand meme, sans etiquette.
  const projetsPromise = listerProjetsCaches().catch(() => []);

  /*
   * La portee est posee dans la requete, pas apres.
   *
   * Une agente ne doit pas recevoir les commandes des autres, meme
   * pour les ecarter a l'affichage : elles seraient deja parties dans
   * son navigateur, et l'adresse de l'API se lit directement. Les
   * traitements internes passent `null` et lisent tout, comme avant.
   */
  const data = await fetchAll<LeadRow>(() => {
    const requete = supabase
      .from("leads")
      .select(COLUMNS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true });
    return restreindre(requete, pourAgent);
  });

  /*
   * Les noms de campagnes partent en meme temps que les commandes,
   * pas apres. Attendre l'un puis l'autre ajoutait deux dixiemes de
   * seconde a une page qui en prenait deja une et demie, pour une
   * requete qui ne depend de rien.
   */
  const campagnes = await campagnesPromise;
  const leads = avecProjets(
    await withProductImages(data.map((r) => toLead(r, campagnes))),
    await projetsPromise
  );
  return withCityTariffs(leads);
}

/**
 * Ce que l'ecran surveille d'une commande, et rien d'autre.
 *
 * La liste se rafraichissait en relisant les deux mille commandes avec
 * leurs quarante colonnes, toutes les vingt secondes et pour chaque
 * onglet ouvert — deux megaoctets a chaque tour pour decouvrir, le
 * plus souvent, que rien n'avait bouge. Le projet y a laisse son quota
 * de trafic.
 *
 * Six colonnes suffisent a savoir qu'il faut relire : les cinq que la
 * liste compare, et l'identifiant qui les rattache. Le reste n'est
 * demande que lorsque quelque chose a change.
 *
 * L'ordre est celui de `listLeads`, sans quoi la comparaison rang par
 * rang verrait changer des commandes qui n'ont fait que se croiser.
 */
export type LeadApercu = Pick<
  Lead,
  | "id"
  | "status"
  | "deliveryStatus"
  | "paymentStatus"
  | "trackingNumber"
  | "assignedTo"
>;

export async function listLeadApercus(
  pourAgent: Portee = null
): Promise<LeadApercu[]> {
  const supabase = getSupabaseServerClient();
  const data = await fetchAll<{
    id: string;
    status: string;
    delivery_status: string | null;
    payment_status: string | null;
    tracking_number: string | null;
    assigned_to: string | null;
  }>(() => {
    const requete = supabase
      .from("leads")
      .select("id,status,delivery_status,payment_status,tracking_number,assigned_to")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true });
    return restreindre(requete, pourAgent);
  });

  return data.map((r) => ({
    id: r.id,
    status: r.status as Lead["status"],
    deliveryStatus: r.delivery_status ?? undefined,
    paymentStatus: r.payment_status ?? undefined,
    trackingNumber: r.tracking_number ?? undefined,
    assignedTo: r.assigned_to ?? "",
  }));
}

/**
 * Le nom de chaque campagne et de chaque publicite, par identifiant.
 *
 * Les commandes ne portent que des identifiants numeriques, venus du
 * lien publicitaire. "120249280533420752" ne dit rien a personne ;
 * le nom de la campagne, si. La table peut etre vide — aucun compte
 * publicitaire branche — et la colonne reste alors simplement vide.
 */
async function nomsDesCampagnes(): Promise<Map<string, string>> {
  const supabase = getSupabaseServerClient();
  // Lecture complete : la table porte les campagnes, leurs ensembles et
  // leurs publicites. Deux cents aujourd'hui, mais elle ne fait que
  // grandir, et passe mille lignes les dernieres campagnes perdraient
  // leur nom dans la colonne CPN sans que rien ne le signale.
  const rows = await fetchAll<{ external_id: string; name: string }>(() =>
    supabase.from("ad_campaigns").select("external_id,name")
  );
  return new Map(rows.map((c) => [c.external_id, c.name]));
}

/**
 * Attache a chaque commande la photo de son produit.
 *
 * Le rapprochement se fait d'abord par code article preleve, qui est
 * exact, puis par nom : une commande de la boutique porte le nom exact
 * du produit, puisque les deux viennent de la meme source.
 */
export async function leadProductImage(id: string): Promise<string | null> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("leads")
    .select("product_name,stock_items")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;

  // Le rapprochement nom/reference est deja ecrit : on le rejoue sur une
  // seule commande plutot que d'en faire une deuxieme version.
  const [resolu] = await withProductImages([
    {
      productName: data.product_name ?? "",
      stockItems: data.stock_items ?? undefined,
    } as Lead,
  ]);
  return resolu?.productImage ?? null;
}

async function withProductImages(leads: Lead[]): Promise<Lead[]> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("products")
    .select("name,image,forcelog_ref")
    .not("image", "is", null);

  const rows = (data ?? []) as {
    name: string;
    image: string;
    forcelog_ref: string | null;
  }[];
  if (rows.length === 0) return leads;

  const index = productImageIndex(
    rows.map((r) => ({
      name: r.name,
      image: r.image,
      forcelogRef: r.forcelog_ref ?? undefined,
    }))
  );

  return leads.map((lead) => {
    const image = imageOfOrder(index, lead);
    return image ? { ...lead, productImage: image } : lead;
  });
}

/**
 * Complete le tarif des commandes qui n'en portent pas, avec celui de
 * leur ville dans le dictionnaire.
 *
 * Seules les commandes sans tarif sont concernees : un tarif deja
 * enregistre est celui qui a ete facture au client, le remplacer par le
 * prix du jour reecrirait l'histoire de la commande.
 */
async function withCityTariffs(leads: Lead[]): Promise<Lead[]> {
  if (!leads.some((l) => !l.tarif && l.ville)) return leads;

  /*
   * Le tarif depend d'abord du transporteur.
   *
   * Les deux ne facturent pas la meme livraison : vingt-cinq dirhams
   * chez l'un, trente-trois chez l'autre, partout au Maroc. Le
   * dictionnaire des villes, lui, porte les tarifs de ForceLog, ville
   * par ville — il reste la reference quand aucun tarif de
   * transporteur n'est connu.
   */
  const [tariffs, routing] = await Promise.all([
    tariffByCityForm().catch(() => null),
    getCarrierRouting().catch(() => null),
  ]);
  // Dictionnaire et reglages indisponibles : afficher les commandes
  // sans tarif vaut mieux que ne pas les afficher du tout.
  if (!tariffs && !routing) return leads;

  /*
   * Une commande pas encore partie prend le tarif du transporteur qui
   * la prendra.
   *
   * La colonne vide ne veut pas dire la meme chose avant et apres
   * l'expedition. Apres, elle dit ForceLog : il etait seul, et c'est
   * bien lui qui a facture. Avant, elle ne dit rien du tout — le
   * transporteur se choisit a la confirmation, et c'est le defaut
   * reglé qui s'appliquera. Lire les deux pareil affichait trente-
   * trois dirhams sur des commandes neuves que Speedaf livrera pour
   * vingt-cinq.
   */
  return leads.map((lead) => {
    if (lead.tarif || !lead.ville) return lead;
    const quel = carrierFacturant(lead, routing?.default ?? carrierOfLead(null));
    const parTransporteur = routing?.tariffs?.[quel];
    const tariff = parTransporteur ?? tariffs?.get(cityKey(lead.ville));
    return tariff === undefined ? lead : { ...lead, tarif: `${tariff} MAD` };
  });
}

/** Le nom et la couleur du projet, pour l'etiquette de la liste. */
function avecProjets(leads: Lead[], projets: Projet[]): Lead[] {
  if (projets.length === 0) return leads;
  const parId = new Map(projets.map((p) => [p.id, p]));
  return leads.map((l) => {
    const p = l.projetId ? parId.get(l.projetId) : undefined;
    return p ? { ...l, projet: p.nom, projetCouleur: p.couleur } : l;
  });
}

/**
 * Une commande renvoyee a l'ecran apres une ecriture garde son
 * etiquette : sans elle, la ligne la perdrait jusqu'au prochain
 * rechargement.
 */
async function nommerProjet(lead: Lead): Promise<Lead> {
  return avecProjets([lead], await listerProjetsCaches().catch(() => []))[0];
}

/** Retrouve une commande par son numero de suivi ForceLog (pour le webhook). */
export async function findLeadByTrackingNumber(
  trackingNumber: string
): Promise<Lead | null> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("leads")
    .select(COLUMNS)
    .eq("tracking_number", trackingNumber)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? toLead(data as LeadRow) : null;
}

export async function createLead(lead: Partial<Lead>): Promise<Lead> {
  const supabase = getSupabaseServerClient();

  // Le projet est pose avant l'attribution : c'est lui qui dit a qui la
  // commande peut aller.
  if (!lead.projetId) {
    const projetId = projetParDefaut(await listerProjetsCaches().catch(() => []));
    if (projetId) lead = { ...lead, projetId };
  }

  /*
   * L'attribution automatique, si elle est en service.
   *
   * Une commande deja attribuee par celui qui la cree garde son agent :
   * la regle sert a remplir les blancs, pas a defaire un choix.
   */
  const assigne =
    lead.assignedTo?.trim() ||
    (await attribuerNouvelleCommande(commandeDepuisLead(lead)).catch(
      () => null
    )) ||
    lead.assignedTo;

  const { data, error } = await supabase
    .from("leads")
    .insert(toRow({ ...lead, assignedTo: assigne }))
    .select(COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  const cree = await nommerProjet(toLead(data as LeadRow));

  // Une commande saisie a la main previent l'exterieur comme une
  // commande venue de la boutique : c'est la meme nouvelle.
  void emit("lead.created", cree);

  return cree;
}

export async function updateLead(
  id: string,
  changes: Partial<Lead>
): Promise<Lead> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("leads")
    .update(toRow(changes))
    .eq("id", id)
    .select(COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return nommerProjet(toLead(data as LeadRow));
}

export async function updateLeads(
  ids: string[],
  changes: Partial<Lead>
): Promise<Lead[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("leads")
    .update(toRow(changes))
    .in("id", ids)
    .select(COLUMNS);

  if (error) throw new Error(error.message);
  return avecProjets(
    (data as LeadRow[]).map((r) => toLead(r)),
    await listerProjetsCaches().catch(() => [])
  );
}

/**
 * Efface la trace d'un colis que le transporteur a annule.
 *
 * Passe par la ligne plutot que par `updateLead` : cote application,
 * les champs de suivi se remplacent mais ne se vident jamais, et il
 * faut pourtant les rendre vides ici. Sans quoi la commande
 * continuerait d'afficher un numero que le transporteur ne reconnait
 * plus, et la synchronisation irait le relire tous les quarts d'heure.
 *
 * Le transporteur, lui, reste inscrit : la commande repart chez le
 * meme, c'est le sens de l'annulation.
 */
export async function clearTracking(id: string): Promise<Lead> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("leads")
    .update({
      tracking_number: null,
      tracking_error: null,
      delivery_status: null,
      delivery_status_code: null,
      deliverer: null,
      deliverer_phone: null,
      delivery_date: null,
      // Plus de colis, plus d'argent en attente chez le transporteur :
      // laisser "Non Paye" le ferait compter dans ce qu'il nous doit.
      payment_status: null,
    })
    .eq("id", id)
    .select(COLUMNS)
    .single();

  if (error) throw new Error(error.message);
  return nommerProjet(toLead(data as LeadRow));
}

export async function deleteLead(id: string): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("leads").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
