"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CircleAlert,
  CircleCheck,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
} from "lucide-react";
import {
  Anneau,
  Carte,
  ChampNombre,
  Curseur,
  Indicateur,
  pourChamp,
} from "./simulator-ui";
import SimulatorMarketModal from "./SimulatorMarketModal";
import {
  CLE_PERSO,
  ETAT_INITIAL,
  MARCHES,
  TAUX_SECOURS,
  convertir,
  marchesDe,
  niveauRoi,
  pointFaible,
  relireEtat,
  scenarioDe,
  simuler,
  type Etat,
  type Frais,
  type Levier,
  type MarchePerso,
  type Niveau,
  type Scenario,
  type Vente,
} from "@/lib/simulateur";

const CLE_ETAT = "simulator:etat";
const CLE_TAUX = "simulator:taux";
const UN_JOUR = 24 * 60 * 60 * 1000;

const NIVEAUX: Record<
  Niveau,
  { titre: string; cadre: string; chiffre: string; Icone: typeof CircleCheck }
> = {
  perte: {
    titre: "Vous perdez de l'argent",
    cadre: "border-red-200 bg-red-50 text-red-700",
    chiffre: "text-red-600",
    Icone: AlertTriangle,
  },
  faible: {
    titre: "Marge faible",
    cadre: "border-orange-200 bg-orange-50 text-orange-700",
    chiffre: "text-orange-600",
    Icone: CircleAlert,
  },
  saine: {
    titre: "Marge saine",
    cadre: "border-blue-200 bg-blue-50 text-blue-700",
    chiffre: "text-blue-600",
    Icone: CircleCheck,
  },
  excellente: {
    titre: "Pret a augmenter le budget",
    cadre: "border-emerald-200 bg-emerald-50 text-emerald-700",
    chiffre: "text-emerald-600",
    Icone: TrendingUp,
  },
};

const CONSEILS: Record<Levier, [string, string]> = {
  confirmation: [
    "Point faible : le taux de confirmation.",
    "Affichez le prix et le paiement a la livraison des la publicite, et rappelez les clients plus vite.",
  ],
  livraison: [
    "Point faible : le taux de livraison.",
    "Verifiez l'adresse au telephone et annoncez le delai avant l'envoi.",
  ],
  coutLead: [
    "Point faible : le cout par lead.",
    "Essayez d'autres videos et d'autres audiences pour le faire baisser.",
  ],
  prixVente: [
    "Point faible : le prix de vente.",
    "Augmentez-le un peu, ou proposez un lot de plusieurs pieces.",
  ],
  coutProduit: [
    "Point faible : le cout du produit.",
    "Negociez avec le fournisseur ou cherchez-en un moins cher.",
  ],
};

const RACCOURCIS = {
  leads: [["Test", 100], ["Validation", 300], ["Lancement", 700]],
  stock: [["Petit lot", 100], ["Lot moyen", 200], ["Gros lot", 400]],
} as const;

const FRAIS: { titre: string; champs: [keyof Frais, string][] }[] = [
  {
    titre: "Centre d'appel",
    champs: [
      ["appelLead", "Par lead"],
      ["appelConfirme", "Par confirmee"],
      ["appelLivre", "Par livree"],
    ],
  },
  {
    titre: "Livraison",
    champs: [
      ["envoiLivre", "Colis livre"],
      ["envoiRetourne", "Colis retourne"],
    ],
  },
  {
    titre: "Autres frais",
    champs: [
      ["preparation", "Preparation"],
      ["codPct", "Commission COD"],
    ],
  },
];

const entier = (n: number) => Math.round(n).toLocaleString("fr-FR");

/**
 * Simulateur de rentabilite.
 *
 * Tout se recalcule a chaque frappe. Chaque marche garde ses propres
 * chiffres, frais compris, dans ce navigateur : passer du Maroc a Oman
 * et revenir ne fait rien perdre.
 */
export default function SimulatorPage() {
  const [etat, setEtat] = useState<Etat>(ETAT_INITIAL);
  const [pret, setPret] = useState(false);
  const [releve, setReleve] = useState<Record<string, number> | null>(null);
  const [ajout, setAjout] = useState(false);

  useEffect(() => {
    let annule = false;
    // Apres le premier rendu, qui se fait aussi sur le serveur, ou la
    // memoire du navigateur n'existe pas.
    const lecture = setTimeout(async () => {
      let garde: { taux?: Record<string, number>; le?: number } = {};
      try {
        setEtat(relireEtat(localStorage.getItem(CLE_ETAT)));
        garde = JSON.parse(localStorage.getItem(CLE_TAUX) ?? "{}") ?? {};
      } catch {
        /* Memoire indisponible : on part des valeurs de depart. */
      }
      setPret(true);
      if (garde.taux && garde.le && Date.now() - garde.le < UN_JOUR) {
        setReleve(garde.taux);
        return;
      }
      try {
        const res = await fetch("https://open.er-api.com/v6/latest/USD");
        const corps = await res.json();
        if (annule || !res.ok || !corps?.rates?.MAD) return;
        // Seules les devises des marches proposes servent ici.
        const taux: Record<string, number> = {};
        for (const devise of Object.keys(TAUX_SECOURS)) {
          if (corps.rates[devise] > 0) taux[devise] = corps.rates[devise];
        }
        setReleve(taux);
        localStorage.setItem(CLE_TAUX, JSON.stringify({ taux, le: Date.now() }));
      } catch {
        /* Sans reponse, les taux de secours suffisent. */
      }
    }, 0);
    return () => {
      annule = true;
      clearTimeout(lecture);
    };
  }, []);

  useEffect(() => {
    if (!pret) return;
    try {
      localStorage.setItem(CLE_ETAT, JSON.stringify(etat));
    } catch {
      /* Memoire pleine ou refusee : la page marche quand meme. */
    }
  }, [etat, pret]);

  const marches = marchesDe(etat);
  const marche = marches.find((m) => m.cle === etat.marche) ?? MARCHES[0];
  const scenario = scenarioDe(etat, marche);
  const { vente, frais } = scenario;

  const taux: Record<string, number> = { ...TAUX_SECOURS, ...releve };
  if (etat.perso && marche.cle === CLE_PERSO) taux[etat.perso.devise] = etat.perso.taux;

  const devise = scenario.enUsd ? "USD" : marche.devise;
  const versEcran = (n: number) => convertir(n, marche.reference, devise, taux);
  const versReference = (n: number) => convertir(n, devise, marche.reference, taux);
  const argent = (n: number) => {
    const v = versEcran(n);
    // Evite "-0,00" quand l'arrondi tombe a zero.
    const net = Math.abs(v) < 0.005 ? 0 : v;
    return `${net.toLocaleString("fr-FR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} ${devise}`;
  };

  function changer(morceau: Partial<Scenario>) {
    setEtat((e) => ({
      ...e,
      scenarios: {
        ...e.scenarios,
        [marche.cle]: { ...scenarioDe(e, marche), ...morceau },
      },
    }));
  }
  const changerVente = (v: Partial<Vente>) => changer({ vente: { ...vente, ...v } });
  const changerFrais = (f: Partial<Frais>) => changer({ frais: { ...frais, ...f } });

  function ajouterMarche(p: MarchePerso) {
    setEtat((e) => {
      const scenarios = { ...e.scenarios };
      delete scenarios[CLE_PERSO];
      return { marche: CLE_PERSO, perso: p, scenarios };
    });
    setAjout(false);
  }
  function retirerMarche() {
    setEtat((e) => {
      const scenarios = { ...e.scenarios };
      delete scenarios[CLE_PERSO];
      return {
        marche: e.marche === CLE_PERSO ? "ma" : e.marche,
        perso: null,
        scenarios,
      };
    });
  }

  const r = simuler(vente, frais);
  const niveau = niveauRoi(r.roi);
  const style = NIVEAUX[niveau];
  const levier = pointFaible(vente, frais);
  const conseil: [string, string] =
    niveau === "excellente"
      ? ["Aucun point faible.", "Augmentez le budget petit a petit et surveillez les resultats."]
      : levier
        ? CONSEILS[levier]
        : ["", "Saisissez vos chiffres pour recevoir un conseil."];

  const fraisModifies = (Object.keys(frais) as (keyof Frais)[]).some(
    (k) => frais[k] !== marche.frais[k]
  );
  const coutLeadTropHaut = vente.coutLead > Math.max(0, r.coutLeadMax) + 0.0001;
  const confirmees = Math.round(r.confirmees);
  const livrees = Math.round(r.livrees);
  const retournees = Math.max(0, confirmees - livrees);

  const fois = (nombre: number, prix: number) => `(${entier(nombre)} x ${argent(prix)})`;
  const postes: {
    nom: string;
    total: number;
    couleur: string;
    details?: [string, number][];
  }[] = [
    {
      nom: "Publicite",
      total: r.pub,
      couleur: "#3b82f6",
      details: [
        [`Budget ${fois(r.leads, vente.coutLead)}`, r.pubHt],
        [`TVA (${pourChamp(vente.tvaPubPct)} %)`, r.pubTva],
      ],
    },
    {
      nom: "Centre d'appel",
      total: r.appels,
      couleur: "#f59e0b",
      details: [
        [`Leads ${fois(r.leads, frais.appelLead)}`, r.appelLead],
        [`Confirmees ${fois(confirmees, frais.appelConfirme)}`, r.appelConfirme],
        [`Livrees ${fois(livrees, frais.appelLivre)}`, r.appelLivre],
      ],
    },
    {
      nom: "Livraison",
      total: r.envois,
      couleur: "#059669",
      details: [
        [`Livres ${fois(livrees, frais.envoiLivre)}`, r.envoiLivre],
        [`Retournes ${fois(retournees, frais.envoiRetourne)}`, r.envoiRetourne],
      ],
    },
    {
      nom: `Preparation ${fois(confirmees, frais.preparation)}`,
      total: r.preparation,
      couleur: "#06b6d4",
    },
    {
      nom: `Commission COD (${pourChamp(frais.codPct)} %)`,
      total: r.cod,
      couleur: "#8b5cf6",
    },
    {
      nom: `Produit ${fois(livrees, vente.coutProduit)}`,
      total: r.produit,
      couleur: "#ec4899",
    },
  ];

  return (
    <div className="scrollbar-hide flex-1 overflow-y-auto bg-gray-50 px-4 py-4 lg:px-6 lg:py-5">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100">
            <Calculator className="h-4 w-4 text-gray-600" />
          </div>
          <div>
            <h1 className="text-h1 font-semibold text-gray-900">Simulator</h1>
            <p className="text-[13px] text-gray-500">
              Estimez le benefice d&apos;un produit avant de le lancer
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {marche.devise !== "USD" && (
            <>
              <span className="text-[12px] text-gray-500">
                1 USD ={" "}
                {(taux[marche.devise] ?? 1).toLocaleString("fr-FR", {
                  maximumFractionDigits: 4,
                })}{" "}
                {marche.devise}{" "}
                {marche.cle === CLE_PERSO ? (
                  "(taux saisi)"
                ) : releve ? (
                  <a
                    href="https://www.exchangerate-api.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-gray-400 hover:underline"
                  >
                    Rates By Exchange Rate API
                  </a>
                ) : (
                  "(taux approximatif)"
                )}
              </span>
              <div className="flex rounded-lg border border-gray-200 bg-white p-0.5">
                {[false, true].map((enUsd) => (
                  <button
                    key={String(enUsd)}
                    onClick={() => changer({ enUsd })}
                    aria-pressed={scenario.enUsd === enUsd}
                    className={`rounded-md px-3 py-1.5 text-[12.5px] font-medium ${
                      scenario.enUsd === enUsd
                        ? "bg-gray-900 text-white"
                        : "text-gray-600 hover:bg-gray-100"
                    }`}
                  >
                    {enUsd ? "USD" : marche.devise}
                  </button>
                ))}
              </div>
            </>
          )}
          <button
            onClick={() => changer({ vente: marche.vente })}
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reinitialiser la vente
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(280px,1fr)_2fr]">
        <div className="min-w-0 space-y-4">
          <Carte titre="Vente">
            <div className="space-y-4">
              <Curseur
                libelle="Taux de confirmation"
                valeur={vente.confirmationPct}
                onChange={(confirmationPct) => changerVente({ confirmationPct })}
              />
              <Curseur
                libelle="Taux de livraison"
                valeur={vente.livraisonPct}
                onChange={(livraisonPct) => changerVente({ livraisonPct })}
              />
              <div className="grid grid-cols-2 gap-3">
                <ChampNombre
                  libelle="Prix de vente"
                  unite={devise}
                  valeur={versEcran(vente.prixVente)}
                  onChange={(n) => changerVente({ prixVente: versReference(n) })}
                />
                <ChampNombre
                  libelle="Cout du produit"
                  unite={devise}
                  valeur={versEcran(vente.coutProduit)}
                  onChange={(n) => changerVente({ coutProduit: versReference(n) })}
                />
                <ChampNombre
                  libelle="Cout par lead"
                  unite={devise}
                  valeur={versEcran(vente.coutLead)}
                  onChange={(n) => changerVente({ coutLead: versReference(n) })}
                />
                <ChampNombre
                  libelle="TVA publicite"
                  unite="%"
                  valeur={vente.tvaPubPct}
                  onChange={(tvaPubPct) => changerVente({ tvaPubPct })}
                />
              </div>
              <p
                className={`rounded-lg px-3 py-2 text-[12px] ${
                  coutLeadTropHaut ? "bg-red-50 text-red-700" : "bg-gray-50 text-gray-600"
                }`}
              >
                Cout par lead a ne pas depasser :{" "}
                <span className="font-mono font-semibold">
                  {r.coutLeadMax > 0.0001 ? argent(r.coutLeadMax) : "--"}
                </span>
              </p>

              <div className="border-t border-gray-100 pt-4">
                <div className="mb-3 grid grid-cols-2 gap-2">
                  {(["leads", "stock"] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => changerVente({ mode })}
                      aria-pressed={vente.mode === mode}
                      className={`rounded-lg border py-2 text-[12.5px] font-medium ${
                        vente.mode === mode
                          ? "border-gray-900 bg-gray-900 text-white"
                          : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                      }`}
                    >
                      {mode === "leads" ? "Par leads" : "Par stock"}
                    </button>
                  ))}
                </div>
                <ChampNombre
                  libelle={vente.mode === "leads" ? "Nombre de leads" : "Pieces a vendre"}
                  valeur={vente.volume}
                  sansVirgule
                  onChange={(volume) => changerVente({ volume })}
                />
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {RACCOURCIS[vente.mode].map(([nom, volume]) => (
                    <button
                      key={nom}
                      onClick={() => changerVente({ volume })}
                      className="rounded-lg border border-gray-200 py-1.5 text-center hover:bg-gray-50"
                    >
                      <span className="block text-[11px] text-gray-500">{nom}</span>
                      <span className="font-mono text-[12.5px] font-semibold text-gray-800">
                        {volume}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="mt-3 flex justify-between text-[12.5px] text-gray-600">
                  {vente.mode === "leads" ? "Commandes livrees attendues" : "Leads necessaires"}
                  <span className="font-mono font-semibold text-gray-900">
                    {vente.mode === "leads"
                      ? entier(r.livrees)
                      : entier(Math.ceil(r.leads - 1e-9))}
                  </span>
                </p>
              </div>
            </div>
          </Carte>

          <div className={`flex items-start gap-3 rounded-xl border p-4 ${style.cadre}`}>
            <style.Icone className="mt-0.5 h-6 w-6 shrink-0" />
            <div>
              <p className="text-[14px] font-semibold">{style.titre}</p>
              <p className="font-mono text-[13px]">
                ROI{" "}
                {r.roi.toLocaleString("fr-FR", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}{" "}
                %
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed">
                <strong className="font-semibold">{conseil[0]}</strong> {conseil[1]}
              </p>
            </div>
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Carte
              titre="Frais"
              action={
                fraisModifies ? (
                  <button
                    onClick={() => changer({ frais: marche.frais })}
                    className="flex items-center gap-1 text-[12px] font-medium text-blue-600 hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Frais par defaut
                  </button>
                ) : (
                  <span className="text-[12px] text-gray-400">Tous modifiables</span>
                )
              }
            >
              <div className="space-y-4">
                {FRAIS.map((groupe) => (
                  <fieldset key={groupe.titre}>
                    <legend className="mb-1.5 text-[12.5px] font-semibold text-gray-700">
                      {groupe.titre}
                    </legend>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {groupe.champs.map(([cle, libelle]) => {
                        const pct = cle === "codPct";
                        return (
                          <ChampNombre
                            key={cle}
                            libelle={libelle}
                            unite={pct ? "%" : devise}
                            valeur={pct ? frais[cle] : versEcran(frais[cle])}
                            onChange={(n) =>
                              changerFrais({ [cle]: pct ? n : versReference(n) })
                            }
                          />
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
            </Carte>

            <Carte titre="Marche">
              <div className="space-y-2">
                {marches.map((m) => {
                  const actif = m.cle === marche.cle;
                  return (
                    <div
                      key={m.cle}
                      className={`flex items-center rounded-lg border ${
                        actif
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-gray-200 text-gray-700 hover:bg-gray-50"
                      }`}
                    >
                      <button
                        onClick={() => setEtat((e) => ({ ...e, marche: m.cle }))}
                        aria-pressed={actif}
                        className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-[13px] font-medium"
                      >
                        <span className="w-6 shrink-0 font-mono text-[11px] text-gray-400">
                          {m.sigle}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{m.nom}</span>
                        <span className="text-[12px] text-gray-500">{m.devise}</span>
                      </button>
                      {m.cle === CLE_PERSO && (
                        <button
                          onClick={retirerMarche}
                          aria-label={`Retirer ${m.nom}`}
                          title="Retirer ce marche"
                          className="mr-1.5 rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {!etat.perso && (
                  <button
                    onClick={() => setAjout(true)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-gray-300 py-2 text-[12.5px] font-medium text-gray-600 hover:bg-gray-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Autre marche
                  </button>
                )}
              </div>
            </Carte>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Indicateur
              titre="Benefice net"
              valeur={argent(r.benefice)}
              couleur={style.chiffre}
              note={
                vente.mode === "leads"
                  ? `sur ${entier(r.leads)} leads`
                  : `pour ${entier(vente.volume)} pieces vendues`
              }
            />
            <Indicateur
              titre="Benefice par commande"
              valeur={argent(r.beneficeParLivree)}
              couleur={style.chiffre}
              note="par commande livree"
            />
            <Indicateur
              titre="ROAS"
              valeur={`${r.roas.toLocaleString("fr-FR", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}x`}
              couleur={style.chiffre}
              note="chiffre d'affaires / publicite"
            />
          </div>

          <Carte titre="Resume financier">
            <div className="grid grid-cols-1 items-center gap-6 xl:grid-cols-[200px_1fr]">
              <Anneau
                parts={postes.map((p) => ({ couleur: p.couleur, valeur: p.total }))}
                total={argent(r.couts)}
              />
              <div className="min-w-0 text-[13px]">
                <div className="flex justify-between gap-3 border-b border-gray-200 pb-2 font-semibold text-gray-900">
                  <span>Chiffre d&apos;affaires</span>
                  <span className="shrink-0 font-mono">{argent(r.chiffre)}</span>
                </div>
                {postes.map((p) => (
                  <div key={p.couleur} className="border-b border-gray-100 py-2">
                    <div className="flex items-center justify-between gap-3 text-gray-800">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: p.couleur }}
                        />
                        {p.nom}
                      </span>
                      <span className="shrink-0 font-mono">{argent(p.total)}</span>
                    </div>
                    {p.details?.map(([nom, montant]) => (
                      <div
                        key={nom}
                        className="mt-1 flex justify-between gap-3 pl-[18px] text-[12px] text-gray-500"
                      >
                        <span>{nom}</span>
                        <span className="shrink-0 font-mono">{argent(montant)}</span>
                      </div>
                    ))}
                  </div>
                ))}
                <div className="flex justify-between gap-3 pt-2 font-semibold text-gray-900">
                  <span>Benefice net</span>
                  <span className={`shrink-0 font-mono ${style.chiffre}`}>
                    {argent(r.benefice)}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              {(
                [
                  ["Confirmees", confirmees, "bg-blue-50 text-blue-700"],
                  ["Livrees", livrees, "bg-emerald-50 text-emerald-700"],
                  ["Retournees", retournees, "bg-orange-50 text-orange-700"],
                ] as const
              ).map(([nom, nombre, couleur]) => (
                <div key={nom} className={`rounded-lg px-2 py-2.5 ${couleur}`}>
                  <p className="text-[12px]">{nom}</p>
                  <p className="font-mono text-[17px] font-semibold">{entier(nombre)}</p>
                </div>
              ))}
            </div>
          </Carte>
        </div>
      </div>

      {ajout && (
        <SimulatorMarketModal onAjouter={ajouterMarche} onFermer={() => setAjout(false)} />
      )}
    </div>
  );
}
