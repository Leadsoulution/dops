import { partageEnPourcentage, type Compteurs, type Part } from "./regles";

/**
 * Le reglage d'attribution de l'ecran "Gestion de la confirmation".
 *
 * Un seul mode est actif a la fois — c'est ce que l'ecran annonce en
 * gros : MODE ACTIF. Des modes qui s'empileraient obligeraient a
 * deviner lequel l'emporte sur l'autre, alors qu'ici on lit en haut de
 * la page a quoi s'en tenir.
 *
 * Ce module ne touche ni a la base ni au navigateur : il recoit une
 * commande et un reglage, il rend un nom. C'est ce qui permet de le
 * verifier par des exemples, et c'est pour cela qu'il est importable
 * des deux cotes.
 */

/** Clef sous laquelle le reglage est range avec ceux des integrations. */
export const ASSIGNATION_SETTINGS_ID = "assignation";

export const MODES_ASSIGNATION = [
  "Par pourcentage",
  "Par date",
  "Par produit",
  "Par source",
  "Par region",
  "Manuel",
] as const;

export type ModeAssignation = (typeof MODES_ASSIGNATION)[number];

/** Une regle "telle valeur revient a telle personne". */
export type RegleValeur = {
  id: string;
  label: string;
  sublabel?: string;
  agent: string;
};

/** Une regle "les commandes de cette periode reviennent a telles personnes". */
export type RegleDate = {
  id: string;
  /** Bornes incluses, au format AAAA-MM-JJ. Une seule suffit. */
  du: string;
  au: string;
  /**
   * Qui se partage la periode.
   *
   * Plusieurs noms sont permis : un mois entier confie a une seule
   * personne la noie, alors qu'une equipe de trois l'absorbe. Les
   * commandes de la periode se repartissent alors a parts egales,
   * celle qui est le plus en retard prenant la suivante.
   */
  agents: string[];
};

export type ConfigAssignation = {
  mode: ModeAssignation;
  /** Poids par agent pour le mode pourcentage. */
  poids: Record<string, number>;
  reglesDate: RegleDate[];
  reglesProduit: RegleValeur[];
  reglesSource: RegleValeur[];
  reglesRegion: RegleValeur[];
  autoAssign: boolean;
  autoReassign: boolean;
  dedup: boolean;
  exclus: string[];
  /**
   * Les comptes qui voient toutes les commandes, comme un
   * administrateur.
   *
   * Une agente qui releve l'ensemble — un robot de suivi, une
   * superviseuse — n'entre dans aucun groupe en particulier et doit
   * pourtant tout lire. Le dire ici le rend visible et modifiable,
   * plutot que grave dans le code.
   */
  voientTout: string[];
  retourEnFile: number;
  tentatives: number;
  transfert: number;
  /** Qui prend la commande quand aucune regle ne la reclame. "" = personne. */
  secours: string;
};

export const CONFIG_PAR_DEFAUT: ConfigAssignation = {
  /*
   * Le mode affiche quand rien n'a encore ete enregistre : celui de
   * l'ecran, pour qu'ouvrir la page ne donne pas l'impression qu'un
   * reglage a change tout seul. Rien ne s'attribue pour autant —
   * l'auto-assignation est eteinte et les poids sont vides tant que
   * personne n'a enregistre.
   */
  mode: "Par pourcentage",
  poids: {},
  reglesDate: [],
  reglesProduit: [],
  reglesSource: [],
  reglesRegion: [],
  autoAssign: false,
  autoReassign: true,
  dedup: true,
  exclus: [],
  voientTout: [],
  retourEnFile: 90,
  tentatives: 3,
  transfert: 18,
  secours: "",
};

/** Ce qu'il faut savoir d'une commande pour decider a qui elle revient. */
export type CommandeAAttribuer = {
  /** Date de creation, au format AAAA-MM-JJ. */
  jour: string;
  /** Codes article preleves, tels qu'ils sont connus. */
  refs: string[];
  /** Nom du produit affiche sur la commande. */
  produit: string;
  source: string;
  ville: string;
  /**
   * Les personnes qui travaillent sur le projet de la commande.
   * Absent : tout le monde. Une commande ne doit jamais aller a une
   * agente qui ne la verrait pas.
   */
  autorises?: string[];
};

function pareil(a: string | undefined, b: string | undefined): boolean {
  const x = (a ?? "").trim().toLowerCase();
  const y = (b ?? "").trim().toLowerCase();
  return x !== "" && x === y;
}

/**
 * La periode couvre-t-elle ce jour ?
 *
 * Les bornes sont incluses et se comparent telles quelles : le format
 * AAAA-MM-JJ se range dans l'ordre chronologique. Une regle sans
 * aucune borne prendrait toutes les commandes et viderait les
 * suivantes — on la refuse plutot que de la laisser faire.
 */
export function couvreLeJour(regle: RegleDate, jour: string): boolean {
  const j = (jour ?? "").slice(0, 10);
  if (!j) return false;
  const du = (regle.du ?? "").trim();
  const au = (regle.au ?? "").trim();
  if (!du && !au) return false;
  if (du && j < du) return false;
  if (au && j > au) return false;
  return true;
}

function parProduit(
  regles: RegleValeur[],
  commande: CommandeAAttribuer
): string | null {
  for (const regle of regles) {
    // Le code article d'abord : c'est lui qui dit ce qui part du stock.
    // Le nom ne sert que de filet, deux produits pouvant le partager.
    const parRef = commande.refs.some((r) => pareil(r, regle.sublabel));
    if (parRef || pareil(commande.produit, regle.label)) {
      return regle.agent?.trim() || null;
    }
  }
  return null;
}

function parValeur(
  regles: RegleValeur[],
  valeur: string
): string | null {
  for (const regle of regles) {
    if (pareil(valeur, regle.label)) return regle.agent?.trim() || null;
  }
  return null;
}

function partsDepuisPoids(poids: Record<string, number>): Part[] {
  return Object.entries(poids)
    .filter(([agent, part]) => agent.trim() !== "" && part > 0)
    .map(([agent, part]) => ({ agent, part }));
}

/**
 * A qui revient cette commande, ou `null` si personne ne la reclame.
 *
 * L'agent de secours rattrape ce qu'aucune regle n'a pris. Sans lui une
 * commande non reclamee reste sans proprietaire — ce qui vaut mieux que
 * de la poser au hasard, mais ce qui l'oublie aussi.
 */
export function agentPourCommande(
  commande: CommandeAAttribuer,
  config: ConfigAssignation,
  compteurs: Compteurs = {}
): string | null {
  const autorises = commande.autorises?.map((n) => n.trim());
  const permis = (nom: string | null | undefined): string | null => {
    const n = nom?.trim();
    if (!n) return null;
    return !autorises || autorises.includes(n) ? n : null;
  };

  const choisi = (() => {
    switch (config.mode) {
      case "Par pourcentage":
        return partageEnPourcentage(
          partsDepuisPoids(config.poids).filter((p) => permis(p.agent)),
          compteurs
        );
      case "Par date": {
        for (const regle of config.reglesDate) {
          if (!couvreLeJour(regle, commande.jour)) continue;
          // Seules celles de la periode qui travaillent sur ce projet.
          const noms = (regle.agents ?? [])
            .map((a) => a.trim())
            .filter((a) => Boolean(permis(a)));
          if (noms.length === 0) return null;
          if (noms.length === 1) return noms[0];
          // A parts egales entre les personnes de cette periode.
          return partageEnPourcentage(
            noms.map((agent) => ({ agent, part: 1 })),
            compteurs
          );
        }
        return null;
      }
      case "Par produit":
        return parProduit(config.reglesProduit, commande);
      case "Par source":
        return parValeur(config.reglesSource, commande.source);
      case "Par region":
        return parValeur(config.reglesRegion, commande.ville);
      // En manuel, rien ne s'attribue tout seul : c'est le sens du mode.
      case "Manuel":
      default:
        return null;
    }
  })();

  const retenu = permis(choisi);
  if (retenu) return retenu;
  if (config.mode === "Manuel") return null;
  return permis(config.secours);
}

/**
 * Le meme reglage, un nom remplace par un autre.
 *
 * Les regles designent les agentes par leur nom — c'est lui que porte
 * la colonne "affectee a". Renommer un compte sans reporter ici laisse
 * des regles qui nomment quelqu'un qui n'existe plus : elles
 * continuent d'attribuer des commandes a un fantome, et personne ne
 * les voit.
 */
export function reglageRenomme(
  config: ConfigAssignation,
  ancien: string,
  nouveau: string
): ConfigAssignation {
  const avant = ancien.trim();
  const apres = nouveau.trim();
  if (!avant || !apres || avant === apres) return config;
  const change = (nom: string) => (nom.trim() === avant ? apres : nom);

  const poids: Record<string, number> = {};
  for (const [nom, part] of Object.entries(config.poids)) {
    poids[change(nom)] = part;
  }

  return {
    ...config,
    poids,
    exclus: config.exclus.map(change),
    secours: change(config.secours),
    reglesDate: config.reglesDate.map((r) => ({
      ...r,
      agents: r.agents.map(change),
    })),
    reglesProduit: config.reglesProduit.map((r) => ({ ...r, agent: change(r.agent) })),
    reglesSource: config.reglesSource.map((r) => ({ ...r, agent: change(r.agent) })),
    reglesRegion: config.reglesRegion.map((r) => ({ ...r, agent: change(r.agent) })),
  };
}

/**
 * Les collegues dont une agente voit les commandes, elle comprise.
 *
 * La cloison ne separe pas les personnes une a une mais par groupe de
 * travail : celles qui se partagent une meme periode se partagent
 * aussi la vue. Deux agentes sur le meme mois doivent pouvoir se
 * relayer — l'une prend le rappel de midi, l'autre celui du soir — et
 * une separation stricte en aurait fait deux files etanches.
 *
 * Rend `null` quand la personne voit tout.
 */
export function groupeDe(
  config: ConfigAssignation,
  agent: string
): string[] | null {
  const nom = agent.trim();
  if (!nom) return null;
  if (config.voientTout.some((n) => n.trim() === nom)) return null;

  const groupe = new Set<string>([nom]);

  // Seules les regles du mode actif comptent : celles des autres modes
  // dorment, et feraient voir a une agente les commandes d'un groupe
  // auquel elle n'appartient pas aujourd'hui.
  if (config.mode === "Par date") {
    for (const regle of config.reglesDate) {
      const noms = regle.agents.map((a) => a.trim()).filter(Boolean);
      if (noms.includes(nom)) noms.forEach((n) => groupe.add(n));
    }
  }

  return [...groupe];
}

function texte(valeur: unknown): string {
  return typeof valeur === "string" ? valeur.trim().slice(0, 200) : "";
}

function nombre(valeur: unknown, defaut: number): number {
  const n = typeof valeur === "number" ? valeur : Number(valeur);
  if (!Number.isFinite(n) || n < 0) return defaut;
  return Math.min(Math.round(n), 100000);
}

function booleen(valeur: unknown, defaut: boolean): boolean {
  return typeof valeur === "boolean" ? valeur : defaut;
}

function reglesValeur(valeur: unknown): RegleValeur[] {
  if (!Array.isArray(valeur)) return [];
  return valeur
    .map((r, i) => {
      const o = (r ?? {}) as Record<string, unknown>;
      return {
        id: texte(o.id) || `r${i}`,
        label: texte(o.label),
        sublabel: texte(o.sublabel) || undefined,
        agent: texte(o.agent),
      };
    })
    .filter((r) => r.label !== "" && r.agent !== "");
}

function reglesDate(valeur: unknown): RegleDate[] {
  if (!Array.isArray(valeur)) return [];
  return valeur
    .map((r, i) => {
      const o = (r ?? {}) as Record<string, unknown>;
      // `agent` au singulier : la forme des premiers reglages
      // enregistres, avant que plusieurs personnes puissent se
      // partager une periode. Les relire ne doit pas les perdre.
      const bruts = Array.isArray(o.agents)
        ? o.agents
        : o.agent !== undefined
          ? [o.agent]
          : [];
      return {
        id: texte(o.id) || `d${i}`,
        du: texte(o.du).slice(0, 10),
        au: texte(o.au).slice(0, 10),
        agents: [...new Set(bruts.map(texte).filter(Boolean))],
      };
    })
    .filter((r) => r.agents.length > 0 && (r.du !== "" || r.au !== ""));
}

/**
 * Remet un reglage relu en base dans une forme sure.
 *
 * Ce qui a ete enregistre hier ne porte pas forcement les champs
 * d'aujourd'hui, et une regle a moitie remplie ne doit pas pouvoir
 * attribuer une commande a personne.
 */
export function normaliserConfig(brut: unknown): ConfigAssignation {
  const o = (brut ?? {}) as Record<string, unknown>;
  const mode = MODES_ASSIGNATION.includes(o.mode as ModeAssignation)
    ? (o.mode as ModeAssignation)
    : CONFIG_PAR_DEFAUT.mode;

  const poids: Record<string, number> = {};
  if (o.poids && typeof o.poids === "object") {
    for (const [agent, part] of Object.entries(o.poids as object)) {
      const nom = texte(agent);
      if (nom) poids[nom] = nombre(part, 0);
    }
  }

  const liste = (valeur: unknown) =>
    Array.isArray(valeur) ? [...new Set(valeur.map(texte).filter(Boolean))] : [];

  return {
    mode,
    poids,
    reglesDate: reglesDate(o.reglesDate),
    reglesProduit: reglesValeur(o.reglesProduit),
    reglesSource: reglesValeur(o.reglesSource),
    reglesRegion: reglesValeur(o.reglesRegion),
    autoAssign: booleen(o.autoAssign, CONFIG_PAR_DEFAUT.autoAssign),
    autoReassign: booleen(o.autoReassign, CONFIG_PAR_DEFAUT.autoReassign),
    dedup: booleen(o.dedup, CONFIG_PAR_DEFAUT.dedup),
    exclus: liste(o.exclus),
    voientTout: liste(o.voientTout),
    retourEnFile: nombre(o.retourEnFile, CONFIG_PAR_DEFAUT.retourEnFile),
    tentatives: nombre(o.tentatives, CONFIG_PAR_DEFAUT.tentatives),
    transfert: nombre(o.transfert, CONFIG_PAR_DEFAUT.transfert),
    secours: texte(o.secours),
  };
}
