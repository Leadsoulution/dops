/**
 * A qui revient une commande qui arrive.
 *
 * L'equipe de confirmation se partage le fichier : une agente par
 * produit, une autre a partir d'une date, le reste en pourcentage.
 * Jusqu'ici l'attribution se faisait a la main, commande par commande,
 * et ce qui n'etait pas attribue n'appartenait a personne.
 *
 * Les regles sont **ordonnees**, et la premiere qui correspond gagne.
 * C'est le seul fonctionnement qui se lit sans documentation : on
 * regarde la liste de haut en bas, on s'arrete a la premiere ligne qui
 * parle de cette commande. Les ordres de priorite implicites — le
 * produit avant la date, la date avant le reste — obligeraient a
 * deviner.
 *
 * Rien ici ne touche a la base : le moteur recoit ce qu'il faut et
 * rend un nom. C'est ce qui permet de le verifier par des exemples.
 */

export type ReglePorte = "produit" | "date" | "pourcentage";

export type Part = { agent: string; part: number };

export type Regle = {
  id: string;
  /** Ordre d'evaluation : 1 passe avant 2. */
  position: number;
  porte: ReglePorte;
  active: boolean;
  /** Pour "produit" et "date" : a qui la commande revient. */
  agent?: string;
  /** Pour "produit" : le code article vise. */
  produitRef?: string;
  /** Pour "date" : bornes incluses, au format AAAA-MM-JJ. */
  duJour?: string;
  auJour?: string;
  /** Pour "pourcentage" : la repartition visee. */
  parts?: Part[];
};

export type CommandeAAttribuer = {
  /** Date de la commande, au format AAAA-MM-JJ. */
  jour: string;
  /** Codes article de la commande, tels qu'ils sont connus. */
  refs: string[];
};

/**
 * Combien de commandes chaque agente a deja recues.
 *
 * Sert au partage en pourcentage : sans ce compte, chaque commande
 * irait a la meme personne — une part visee ne dit rien toute seule,
 * elle se mesure a ce qui a deja ete distribue.
 */
export type Compteurs = Record<string, number>;

function correspondProduit(regle: Regle, commande: CommandeAAttribuer): boolean {
  const vise = (regle.produitRef ?? "").trim().toLowerCase();
  if (!vise) return false;
  return commande.refs.some((r) => (r ?? "").trim().toLowerCase() === vise);
}

function correspondDate(regle: Regle, commande: CommandeAAttribuer): boolean {
  const jour = (commande.jour ?? "").slice(0, 10);
  if (!jour) return false;
  // Les bornes sont incluses, et comparables telles quelles : le format
  // AAAA-MM-JJ se range dans l'ordre chronologique.
  if (regle.duJour && jour < regle.duJour) return false;
  if (regle.auJour && jour > regle.auJour) return false;
  // Une regle de date sans aucune borne prendrait tout : on la refuse
  // plutot que de la laisser vider les suivantes.
  return Boolean(regle.duJour || regle.auJour);
}

/**
 * L'agente la plus en retard sur sa part.
 *
 * On compare ce que chacune a recu a ce qu'elle devrait avoir une fois
 * cette commande placee. Celle qui manque le plus la prend. Sur la
 * duree, les proportions se tiennent ; et le depart se fait dans
 * l'ordre de la liste plutot qu'au hasard.
 */
export function partageEnPourcentage(
  parts: Part[],
  compteurs: Compteurs
): string | null {
  const valides = parts.filter((p) => p.agent?.trim() && p.part > 0);
  if (valides.length === 0) return null;

  const totalParts = valides.reduce((s, p) => s + p.part, 0);
  if (totalParts <= 0) return null;

  const dejaPlacees = valides.reduce((s, p) => s + (compteurs[p.agent] ?? 0), 0);
  const apres = dejaPlacees + 1;

  let choisie: string | null = null;
  let plusGrandManque = -Infinity;
  for (const p of valides) {
    const vise = (p.part / totalParts) * apres;
    const manque = vise - (compteurs[p.agent] ?? 0);
    if (manque > plusGrandManque) {
      plusGrandManque = manque;
      choisie = p.agent;
    }
  }
  return choisie;
}

/**
 * A qui attribuer cette commande, ou `null` si aucune regle ne la
 * reclame — elle reste alors a attribuer a la main, ce qui vaut mieux
 * que de la poser au hasard.
 */
export function agentPourCommande(
  commande: CommandeAAttribuer,
  regles: Regle[],
  compteurs: Compteurs = {}
): string | null {
  const ordonnees = regles
    .filter((r) => r.active)
    .sort((a, b) => a.position - b.position);

  for (const regle of ordonnees) {
    if (regle.porte === "produit" && correspondProduit(regle, commande)) {
      return regle.agent?.trim() || null;
    }
    if (regle.porte === "date" && correspondDate(regle, commande)) {
      return regle.agent?.trim() || null;
    }
    if (regle.porte === "pourcentage") {
      const choisie = partageEnPourcentage(regle.parts ?? [], compteurs);
      if (choisie) return choisie;
    }
  }
  return null;
}
