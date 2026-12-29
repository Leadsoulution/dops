import "server-only";
import { getSupabaseServerClient } from "./server";
import { fetchAll } from "./page";
import {
  getIntegrationSettings,
  saveIntegrationSettings,
} from "./integrations";
import {
  agentPourCommande,
  ASSIGNATION_SETTINGS_ID,
  normaliserConfig,
  reglageRenomme,
  type CommandeAAttribuer,
  type ConfigAssignation,
} from "@/lib/assignment/config";
import type { Compteurs } from "@/lib/assignment/regles";
import type { Actor } from "./lead-events";
import { parseLeadDate } from "@/components/dashboard/leads-data";
import { agentsParProjet, listerProjetsCaches } from "./projets";

/*
 * Qui travaille sur quel projet, relu au plus une fois par minute pour
 * les memes raisons que le reglage : une rafale d'import n'apprendrait
 * rien de plus a chaque commande.
 */
let cacheEquipes: { val: Awaited<ReturnType<typeof agentsParProjet>>; expire: number } | null = null;

async function equipes() {
  if (cacheEquipes && cacheEquipes.expire > Date.now()) return cacheEquipes.val;
  const val = await agentsParProjet();
  cacheEquipes = { val, expire: Date.now() + 60_000 };
  return val;
}

/**
 * Les personnes a qui une commande de ce projet peut aller : les
 * agentes du projet, et les administrateurs, qui voient tout. Sans
 * projet connu, ou equipes illisibles, personne n'est ecarte.
 */
async function autorisesPour(projetId: string | null | undefined): Promise<string[] | undefined> {
  if (!projetId) return undefined;
  const e = await equipes().catch(() => null);
  if (!e) return undefined;
  // Les agentes du projet central travaillent sur toutes les commandes.
  const central = (await listerProjetsCaches().catch(() => [])).find((p) => p.central);
  return [
    ...e.admins,
    ...(e.parProjet.get(projetId) ?? []),
    ...(central && central.id !== projetId ? (e.parProjet.get(central.id) ?? []) : []),
  ];
}

/**
 * L'attribution des commandes, appliquee en masse.
 *
 * Attribuer commande par commande depuis la liste marche, mais ne tient
 * pas a l'echelle : deux mille commandes a cocher, et chaque journee qui
 * en ajoute cent. Le reglage de l'ecran "Gestion de la confirmation"
 * decide une fois pour toutes, et ce module l'applique.
 */

export async function getConfigAssignation(): Promise<ConfigAssignation> {
  const brut = await getIntegrationSettings<Record<string, unknown>>(
    ASSIGNATION_SETTINGS_ID
  );
  return normaliserConfig(brut);
}

export async function saveConfigAssignation(
  brut: unknown
): Promise<ConfigAssignation> {
  const config = normaliserConfig(brut);
  await saveIntegrationSettings(
    ASSIGNATION_SETTINGS_ID,
    config as unknown as Record<string, unknown>
  );
  oublierConfigAssignation();
  return config;
}

type LigneAAttribuer = {
  id: string;
  date: string | null;
  created_at: string;
  product_name: string | null;
  stock_items: string | null;
  source: string | null;
  ville: string | null;
  project_id: string | null;
};

/**
 * Le jour d'une commande, au format AAAA-MM-JJ.
 *
 * C'est la date de la commande qui compte, pas celle de son arrivee
 * ici. Une fournee importee a une heure du matin contenait des
 * commandes de la veille : toutes portaient le meme horodatage
 * d'import, et une regle "a partir du 30" les a prises pour des
 * commandes du 30. L'ecran, lui, affichait bien le 29.
 *
 * L'horodatage d'import reste le filet : une commande dont la date est
 * illisible vaut mieux rangee a son arrivee que nulle part.
 */
export function jourDeLaCommande(
  date: string | null | undefined,
  arrivee?: string | null
): string {
  const lue = parseLeadDate(date ?? undefined);
  if (lue) {
    const mois = `${lue.getMonth() + 1}`.padStart(2, "0");
    const jour = `${lue.getDate()}`.padStart(2, "0");
    return `${lue.getFullYear()}-${mois}-${jour}`;
  }
  return (arrivee ?? "").slice(0, 10);
}

/**
 * Reporte un changement de nom sur les commandes attribuees.
 *
 * La cloison compare la colonne "affectee a" au nom du compte
 * connecte : tant que les deux ne concordent pas, la personne ouvre
 * une application vide sur ses propres commandes.
 *
 * Rend le nombre de commandes reportees.
 */
export async function renommerAgent(
  ancien: string,
  nouveau: string
): Promise<number> {
  const avant = ancien.trim();
  const apres = nouveau.trim();
  if (!avant || !apres || avant === apres) return 0;

  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("leads")
    .update({ assigned_to: apres })
    .eq("assigned_to", avant)
    .select("id");
  if (error) throw new Error(error.message);

  const config = await getConfigAssignation();
  await saveConfigAssignation(reglageRenomme(config, avant, apres));
  return (data ?? []).length;
}

/**
 * Les codes article d'une commande.
 *
 * `stock_items` s'ecrit "REF:quantite", plusieurs articles separes par
 * des virgules. On ne garde que les references : la quantite ne dit pas
 * a qui la commande revient.
 */
export function refsDeLaCommande(stockItems: string | null): string[] {
  if (!stockItems) return [];
  return stockItems
    .split(",")
    .map((part) => part.split(":")[0]?.trim() ?? "")
    .filter(Boolean);
}

function versCommande(row: LigneAAttribuer): CommandeAAttribuer {
  return {
    jour: jourDeLaCommande(row.date, row.created_at),
    refs: refsDeLaCommande(row.stock_items),
    produit: row.product_name ?? "",
    source: row.source ?? "",
    ville: row.ville ?? "",
  };
}

export type ResultatDispatch = {
  /** Commandes sans proprietaire au moment du calcul. */
  candidates: number;
  /** Commandes effectivement attribuees. */
  attribuees: number;
  /** Combien chacun a recu dans cette passe. */
  parAgent: Record<string, number>;
  /** Candidates qu'aucune regle n'a reclamees. */
  sansRegle: number;
};

const LOT = 200;

/**
 * Attribue les commandes qui n'appartiennent a personne.
 *
 * Ne touche jamais a une commande deja attribuee : une passe de dispatch
 * ne doit pas retirer a une agente un dossier qu'elle a commence a
 * travailler. Relancer deux fois de suite ne change donc rien la seconde
 * fois, et c'est voulu.
 *
 * `apercu` calcule sans ecrire : l'ecran annonce ce qui va se passer
 * avant que l'on confirme.
 */
export async function dispatcherNonAffectees(
  config: ConfigAssignation,
  acteur: Actor,
  options: { apercu?: boolean } = {}
): Promise<ResultatDispatch> {
  const supabase = getSupabaseServerClient();

  const lignes = await fetchAll<LigneAAttribuer>(() =>
    supabase
      .from("leads")
      .select("id,date,created_at,product_name,stock_items,source,ville,project_id")
      .or("assigned_to.is.null,assigned_to.eq.")
      // Les plus anciennes d'abord : le partage en pourcentage suit
      // l'ordre d'arrivee, comme il le ferait au fil de l'eau.
      .order("created_at", { ascending: true })
  );

  /*
   * Le partage en pourcentage se mesure a ce qui a deja ete distribue.
   * Partir de zero donnerait tout le rattrapage a la premiere de la
   * liste alors qu'elle a peut-etre deja sa part.
   */
  const compteurs: Compteurs = demandeUnPartage(config)
    ? await compterParAgent(agentsDuReglage(config))
    : {};

  const parAgent: Record<string, number> = {};
  const lots = new Map<string, string[]>();
  let sansRegle = 0;

  for (const ligne of lignes) {
    const agent = agentPourCommande(
      { ...versCommande(ligne), autorises: await autorisesPour(ligne.project_id) },
      config,
      compteurs
    );
    if (!agent) {
      sansRegle += 1;
      continue;
    }
    compteurs[agent] = (compteurs[agent] ?? 0) + 1;
    parAgent[agent] = (parAgent[agent] ?? 0) + 1;
    const liste = lots.get(agent);
    if (liste) liste.push(ligne.id);
    else lots.set(agent, [ligne.id]);
  }

  const attribuees = lignes.length - sansRegle;

  if (!options.apercu && attribuees > 0) {
    const quand = new Date().toISOString();
    for (const [agent, ids] of lots) {
      for (let i = 0; i < ids.length; i += LOT) {
        const tranche = ids.slice(i, i + LOT);
        const { error } = await supabase
          .from("leads")
          .update({ assigned_to: agent })
          .in("id", tranche);
        if (error) throw new Error(error.message);

        // Le journal garde la trace : sans elle, personne ne saurait
        // d'ou vient une attribution ni quand elle a eu lieu.
        await supabase.from("lead_events").insert(
          tranche.map((id) => ({
            lead_id: id,
            actor_name: acteur.name,
            actor_id: acteur.id ?? null,
            field: "Assigne a",
            old_value: null,
            new_value: agent,
            created_at: quand,
          }))
        );
      }
    }
  }

  return { candidates: lignes.length, attribuees, parAgent, sansRegle };
}

/**
 * Combien de commandes chacune de ces personnes a deja.
 *
 * Un comptage par tete, sans corps de reponse : relire les deux mille
 * lignes pour n'en garder qu'une colonne coutait de la bande passante
 * a chaque commande entrante, et la facture s'en ressentait.
 *
 * Seul le partage en pourcentage en a besoin — les autres modes
 * designent quelqu'un sans regarder ce qu'il a deja.
 */
async function compterParAgent(noms: string[]): Promise<Compteurs> {
  if (noms.length === 0) return {};
  const supabase = getSupabaseServerClient();
  const comptes = await Promise.all(
    noms.map(async (nom) => {
      const { count } = await supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("assigned_to", nom);
      return [nom, count ?? 0] as const;
    })
  );
  return Object.fromEntries(comptes);
}

/**
 * Les noms que le reglage est susceptible de citer.
 *
 * Seuls ceux-la sont comptes : un partage, qu'il soit en pourcentage ou
 * entre les agentes d'une meme periode, se decide sur ce que chacune a
 * deja. Les autres n'entrent pas dans le calcul.
 */
function agentsDuReglage(config: ConfigAssignation): string[] {
  const noms = new Set<string>();
  for (const [agent, part] of Object.entries(config.poids)) {
    if (part > 0) noms.add(agent);
  }
  for (const regle of config.reglesDate) {
    if (regle.agents.length > 1) regle.agents.forEach((a) => noms.add(a));
  }
  return [...noms];
}

/** Le reglage a-t-il besoin de savoir qui a deja combien ? */
function demandeUnPartage(config: ConfigAssignation): boolean {
  if (config.mode === "Par pourcentage") return true;
  if (config.mode === "Par date") {
    return config.reglesDate.some((r) => r.agents.length > 1);
  }
  return false;
}

/*
 * Le reglage est relu au plus une fois par minute.
 *
 * Une rafale d'import de la boutique pose cinquante commandes en
 * quelques secondes : cinquante lectures du meme reglage n'apprendraient
 * rien de plus que la premiere. Une minute de retard sur un changement
 * de regle n'a aucune consequence — la commande suivante le verra.
 */
let cache: { config: ConfigAssignation; expire: number } | null = null;
const DUREE_CACHE = 60_000;

export async function getConfigAssignationCachee(): Promise<ConfigAssignation> {
  const maintenant = Date.now();
  if (cache && cache.expire > maintenant) return cache.config;
  const config = await getConfigAssignation();
  cache = { config, expire: maintenant + DUREE_CACHE };
  return config;
}

/** A appeler quand le reglage change, pour ne pas servir l'ancien. */
export function oublierConfigAssignation(): void {
  cache = null;
}

/**
 * L'etat d'une rafale d'attributions.
 *
 * Importer trente commandes d'un coup doit les repartir entre les
 * agents, pas les donner toutes a la meme : les compteurs comptent
 * aussi ce que la rafale vient de poser.
 */
export type Rafale = { compteurs: Compteurs | null };

export function nouvelleRafale(): Rafale {
  return { compteurs: null };
}

/**
 * A qui revient une commande qui arrive, ou `null` si personne.
 *
 * Rend `null` des que l'auto-assignation est eteinte : c'est
 * l'interrupteur de l'ecran, et il doit pouvoir tout arreter sans qu'on
 * ait a defaire les regles.
 */
export async function attribuerNouvelleCommande(
  commande: CommandeAAttribuer & { projetId?: string | null },
  rafale: Rafale = nouvelleRafale()
): Promise<string | null> {
  const config = await getConfigAssignationCachee();
  if (!config.autoAssign || config.mode === "Manuel") return null;
  if (commande.autorises === undefined) {
    commande = { ...commande, autorises: await autorisesPour(commande.projetId) };
  }

  if (demandeUnPartage(config) && rafale.compteurs === null) {
    rafale.compteurs = await compterParAgent(agentsDuReglage(config));
  }
  const compteurs = rafale.compteurs ?? {};

  const agent = agentPourCommande(commande, config, compteurs);
  if (agent) compteurs[agent] = (compteurs[agent] ?? 0) + 1;
  return agent;
}

/** La commande telle que le moteur la lit, depuis ce qu'on sait d'elle. */
export function commandeDepuisLead(lead: {
  date?: string | null;
  productName?: string | null;
  stockItems?: string | null;
  source?: string | null;
  ville?: string | null;
  projetId?: string | null;
}): CommandeAAttribuer & { projetId?: string | null } {
  return {
    projetId: lead.projetId,
    // La date que porte la commande ; a defaut, aujourd'hui — elle
    // n'est pas encore en base et n'a pas d'horodatage d'arrivee.
    jour: jourDeLaCommande(lead.date, new Date().toISOString()),
    refs: refsDeLaCommande(lead.stockItems ?? null),
    produit: lead.productName ?? "",
    source: lead.source ?? "",
    ville: lead.ville ?? "",
  };
}
