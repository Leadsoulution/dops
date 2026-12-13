"use client";

import Image from "next/image";
import { Inter } from "next/font/google";
import { useEffect, useState } from "react";
import {
  Banknote,
  Calculator,
  ChartPie,
  CircleAlert,
  CircleCheck,
  Info,
  Moon,
  Rocket,
  Sun,
  Trash2,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import {
  Anneau,
  Carte,
  ChampNombre,
  Curseur,
  Resultat,
  pourChamp,
  type Montant,
} from "./simulator-ui";
import SimulatorMarketModal, { SimulatorDeleteModal } from "./SimulatorMarketModal";
import css from "./simulator.module.css";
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

const inter = Inter({ subsets: ["latin"] });

const CLE_ETAT = "simulator:etat";
const CLE_TAUX = "simulator:taux";
const CLE_SOMBRE = "simulator:sombre";
const UN_JOUR = 24 * 60 * 60 * 1000;

const NIVEAUX: Record<Niveau, { titre: string; Icone: typeof CircleCheck }> = {
  perte: { titre: "Loss alert", Icone: TriangleAlert },
  faible: { titre: "Weak margin", Icone: CircleAlert },
  saine: { titre: "Healthy margin", Icone: CircleCheck },
  excellente: { titre: "Scaling opportunity", Icone: TrendingUp },
};

const CONSEILS: Record<Levier, [string, string]> = {
  confirmation: [
    "Weakest point: confirmation rate.",
    "Show the price and cash on delivery in the ad itself, and call new leads faster.",
  ],
  livraison: [
    "Weakest point: delivery rate.",
    "Check the address on the call and announce the delivery day before shipping.",
  ],
  coutLead: [
    "Weakest point: ad cost per lead.",
    "Try other videos and other audiences to bring it down.",
  ],
  prixVente: [
    "Weakest point: selling price.",
    "Increase it slightly, or offer a pack of several pieces.",
  ],
  coutProduit: [
    "Weakest point: product cost.",
    "Ask your supplier for a better price or look for a cheaper one.",
  ],
};

const RACCOURCIS = {
  leads: [["Test", 100], ["Validate", 300], ["Scale", 700]],
  stock: [["Starter", 100], ["Standard", 200], ["Bulk", 400]],
} as const;

/** Une rangee de la carte des frais par ligne. */
const FRAIS: [keyof Frais, string][][] = [
  [
    ["appelLead", "Call Center Lead"],
    ["appelConfirme", "Call Center Confirmed"],
    ["appelLivre", "Call Center Delivered"],
  ],
  [
    ["envoiLivre", "Shipping Delivered"],
    ["envoiRetourne", "Shipping Returned"],
  ],
  [
    ["preparation", "Fulfillment"],
    ["codPct", "COD Fee"],
  ],
];

const entier = (n: number) => Math.round(n).toLocaleString("en-US");

const BOUTON_ENTETE =
  "flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-[5.6px] border border-(--bord) bg-(--champ) transition-colors hover:bg-(--champ-survol)";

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
  const [releve, setReleve] = useState<{ taux: Record<string, number>; le: number } | null>(
    null
  );
  const [fenetre, setFenetre] = useState<"ajout" | "retrait" | null>(null);
  /** Rappelle de saisir les frais d'un marche qui vient d'etre ajoute. */
  const [rappel, setRappel] = useState(false);
  const [sombre, setSombre] = useState(false);
  const [defile, setDefile] = useState(false);

  useEffect(() => {
    let annule = false;
    // Apres le premier rendu, qui se fait aussi sur le serveur, ou la
    // memoire du navigateur n'existe pas.
    const lecture = setTimeout(async () => {
      let garde: { taux?: Record<string, number>; le?: number } = {};
      try {
        setEtat(relireEtat(localStorage.getItem(CLE_ETAT)));
        setSombre(localStorage.getItem(CLE_SOMBRE) === "1");
        garde = JSON.parse(localStorage.getItem(CLE_TAUX) ?? "{}") ?? {};
      } catch {
        /* Memoire indisponible : on part des valeurs de depart. */
      }
      setPret(true);
      if (garde.taux && garde.le && Date.now() - garde.le < UN_JOUR) {
        setReleve({ taux: garde.taux, le: garde.le });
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
        const lu = { taux, le: Date.now() };
        setReleve(lu);
        localStorage.setItem(CLE_TAUX, JSON.stringify(lu));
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
      localStorage.setItem(CLE_SOMBRE, sombre ? "1" : "0");
    } catch {
      /* Memoire pleine ou refusee : la page marche quand meme. */
    }
  }, [etat, pret, sombre]);

  const marches = marchesDe(etat);
  const marche = marches.find((m) => m.cle === etat.marche) ?? MARCHES[0];
  const scenario = scenarioDe(etat, marche);
  const { vente, frais } = scenario;

  const taux: Record<string, number> = { ...TAUX_SECOURS, ...releve?.taux };
  if (etat.perso && marche.cle === CLE_PERSO) taux[etat.perso.devise] = etat.perso.taux;

  const devise = scenario.enUsd ? "USD" : marche.devise;
  const versEcran = (n: number) => convertir(n, marche.reference, devise, taux);
  const versReference = (n: number) => convertir(n, devise, marche.reference, taux);
  const symbole = devise === "USD" ? "$" : devise;
  const decouper = (n: number): Montant => {
    const v = versEcran(n);
    const [ent, dec] = Math.abs(v)
      .toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      .split(".");
    // Evite "-0.00" quand l'arrondi tombe a zero.
    return { signe: v <= -0.005 ? "-" : "", symbole, entier: ent, decimales: `.${dec}` };
  };
  const argent = (n: number) => {
    const m = decouper(n);
    return `${m.signe}${m.symbole} ${m.entier}${m.decimales}`;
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
  const changerFrais = (f: Partial<Frais>) => {
    changer({ frais: { ...frais, ...f } });
    setRappel(false);
  };

  function ajouterMarche(p: MarchePerso) {
    setEtat((e) => {
      const scenarios = { ...e.scenarios };
      delete scenarios[CLE_PERSO];
      return { marche: CLE_PERSO, perso: p, scenarios };
    });
    setFenetre(null);
    setRappel(true);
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
    setFenetre(null);
    setRappel(false);
  }

  const r = simuler(vente, frais);
  const niveau = niveauRoi(r.roi);
  const { titre: titreNiveau, Icone: IconeNiveau } = NIVEAUX[niveau];
  const levier = pointFaible(vente, frais);
  const conseil: [string, string] =
    niveau === "excellente"
      ? ["No weak point.", "Raise the budget step by step and keep watching your numbers."]
      : levier
        ? CONSEILS[levier]
        : ["", "Fill in your numbers to receive advice."];

  const fraisModifies = (Object.keys(frais) as (keyof Frais)[]).some(
    (k) => frais[k] !== marche.frais[k]
  );
  const coutLeadTropHaut = vente.coutLead > Math.max(0, r.coutLeadMax) + 0.0001;
  const confirmees = Math.round(r.confirmees);
  const livrees = Math.round(r.livrees);
  const retournees = Math.max(0, confirmees - livrees);
  const tauxManuel = marche.cle === CLE_PERSO;
  const tauxMarche = taux[marche.devise] ?? 1;

  const fois = (nombre: number, prix: number) => `(${entier(nombre)} × ${argent(prix)})`;
  const postes: {
    nom: string;
    formule?: string;
    total: number;
    couleur: string;
    details?: [string, string, number][];
  }[] = [
    {
      nom: "Total Ad Spend",
      total: r.pub,
      couleur: "#3b82f6",
      details: [
        ["Ad Spend", fois(r.leads, vente.coutLead), r.pubHt],
        ["Ads VAT", `(${pourChamp(vente.tvaPubPct)}%)`, r.pubTva],
      ],
    },
    {
      nom: "Call Center",
      total: r.appels,
      couleur: "#f59e0b",
      details: [
        ["Call Center Lead", fois(r.leads, frais.appelLead), r.appelLead],
        ["Call Center Confirmed", fois(confirmees, frais.appelConfirme), r.appelConfirme],
        ["Call Center Delivered", fois(livrees, frais.appelLivre), r.appelLivre],
      ],
    },
    {
      nom: "Shipping",
      total: r.envois,
      couleur: "#0c9668",
      details: [
        ["Shipping Delivered", fois(livrees, frais.envoiLivre), r.envoiLivre],
        ["Shipping Returned", fois(retournees, frais.envoiRetourne), r.envoiRetourne],
      ],
    },
    {
      nom: "Fulfillment",
      formule: fois(confirmees, frais.preparation),
      total: r.preparation,
      couleur: "#02d2f5",
    },
    {
      nom: "COD Fee",
      formule: `(${pourChamp(frais.codPct)}%)`,
      total: r.cod,
      couleur: "#8b5cf6",
    },
    {
      nom: "Product",
      formule: fois(livrees, vente.coutProduit),
      total: r.produit,
      couleur: "#ec4899",
    },
  ];

  return (
    <div
      className={`${css.page} ${inter.className} min-w-0 flex-1 overflow-y-auto`}
      data-sombre={sombre}
      data-niveau={niveau}
      onScroll={(e) => setDefile(e.currentTarget.scrollTop > 15)}
    >
      {/* Les largeurs suivent la place laissee par la barre laterale, et
          non celle de l'ecran : d'ou le conteneur. */}
      <div className="@container">
        <header
          className="sticky top-0 z-10 border-b border-(--bord) backdrop-blur-md transition-colors duration-300"
          style={{ backgroundColor: defile ? "var(--entete-defile)" : "var(--entete)" }}
        >
          <div className="mx-auto flex max-w-[1360px] flex-col justify-between gap-4 px-4 py-3 @2xl:flex-row @2xl:items-center @3xl:px-6">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[11px] bg-linear-to-b from-[#408ff3] to-[#0265ff]">
                <Calculator className="h-7 w-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl leading-tight font-black tracking-tight text-(--titre)">
                  Profit Simulator
                </h1>
                <p className="text-xs font-medium text-(--gris)">
                  Estimate what a product will earn before you launch it.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 self-end @2xl:self-auto">
              {marche.devise !== "USD" && (
                <>
                  <div className="group relative flex h-8 shrink-0 items-center gap-2 rounded-full border border-(--bord) bg-(--champ) px-3 text-xs whitespace-nowrap text-slate-400">
                    <span className="relative flex h-2 w-2">
                      {(tauxManuel || releve) && (
                        <span className={`${css.onde} absolute inset-0 rounded-full bg-emerald-400`} />
                      )}
                      <span
                        className={`relative h-2 w-2 rounded-full ${
                          tauxManuel || releve ? "bg-emerald-500" : "bg-amber-400"
                        }`}
                      />
                    </span>
                    <span>
                      $ = {marche.devise}{" "}
                      <span className="font-medium text-(--libelle)">
                        {tauxMarche.toFixed(tauxMarche < 1 ? 4 : 2)}
                      </span>
                    </span>
                    <span className="pointer-events-none absolute top-full left-1/2 mt-1.5 -translate-x-1/2 rounded-[3px] bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                      {tauxManuel
                        ? "Manual rate"
                        : releve
                          ? `Updated ${new Date(releve.le).toLocaleString("en-GB", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}`
                          : "Offline rate"}
                    </span>
                  </div>
                  <div className="flex h-8 w-28 shrink-0 rounded-[5.6px] bg-(--bascule) p-0.5">
                    {[false, true].map((enUsd) => (
                      <button
                        key={String(enUsd)}
                        onClick={() => changer({ enUsd })}
                        aria-pressed={scenario.enUsd === enUsd}
                        className={`w-1/2 cursor-pointer rounded-[4.2px] text-xs transition-all duration-200 ${
                          scenario.enUsd === enUsd
                            ? "bg-white font-bold text-[#1D1F23]"
                            : "font-medium text-white/90 hover:text-white"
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
                className={`${BOUTON_ENTETE} px-2.5 text-[10px] font-medium text-(--libelle)`}
              >
                Reset Defaults
              </button>
              <button
                onClick={() => setSombre((s) => !s)}
                aria-label={sombre ? "Light theme" : "Dark theme"}
                className={`${BOUTON_ENTETE} w-[34px] text-(--bleu)`}
              >
                {sombre ? (
                  <Sun className="h-4 w-4 fill-current" />
                ) : (
                  <Moon className="h-4 w-4 fill-current" />
                )}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1360px] p-4 @3xl:p-6">
          <div className="grid grid-cols-1 gap-3.5 @5xl:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-[11px] @5xl:col-span-4">
              <Carte titre="Selling Parameters">
                <div className="mt-4 space-y-4">
                  <Curseur
                    libelle="Confirmed Rate"
                    valeur={vente.confirmationPct}
                    onChange={(confirmationPct) => changerVente({ confirmationPct })}
                  />
                  <Curseur
                    libelle="Delivered Rate"
                    valeur={vente.livraisonPct}
                    onChange={(livraisonPct) => changerVente({ livraisonPct })}
                  />
                  <ChampNombre
                    libelle="Product Cost"
                    avant={symbole}
                    valeur={versEcran(vente.coutProduit)}
                    onChange={(n) => changerVente({ coutProduit: versReference(n) })}
                  />
                  <div className="grid grid-cols-2 items-start gap-2">
                    <div className="min-w-0">
                      <ChampNombre
                        libelle="Ad Cost (CPL)"
                        avant={symbole}
                        valeur={versEcran(vente.coutLead)}
                        onChange={(n) => changerVente({ coutLead: versReference(n) })}
                      />
                      <p
                        className={`mt-1 flex items-center gap-1 text-[11px] leading-[15px] whitespace-nowrap ${
                          coutLeadTropHaut
                            ? `font-medium ${sombre ? "text-[#ff5c5c]" : "text-red-600"}`
                            : "text-(--gris)"
                        }`}
                      >
                        <Info className="h-3 w-3 shrink-0" />
                        Breakeven CPL: {r.coutLeadMax > 0.0001 ? argent(r.coutLeadMax) : "--"}
                      </p>
                    </div>
                    <ChampNombre
                      libelle="Ads VAT"
                      apres="%"
                      valeur={vente.tvaPubPct}
                      onChange={(tvaPubPct) => changerVente({ tvaPubPct })}
                    />
                  </div>
                  <ChampNombre
                    libelle="Selling Price"
                    avant={symbole}
                    valeur={versEcran(vente.prixVente)}
                    onChange={(n) => changerVente({ prixVente: versReference(n) })}
                  />
                </div>

                <div className="mt-10 space-y-2.5 border-t border-(--bord) pt-6">
                  <p className="text-xs font-medium text-(--libelle)">Volume Scenario</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["leads", "stock"] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => changerVente({ mode })}
                        aria-pressed={vente.mode === mode}
                        className={`h-[42px] cursor-pointer rounded-[5.6px] border border-(--bleu) text-xs font-semibold transition-colors ${
                          vente.mode === mode
                            ? "bg-(--bleu) text-white"
                            : "bg-(--champ) text-(--texte) hover:bg-(--champ-survol)"
                        }`}
                      >
                        {mode === "leads" ? "By Leads" : "By Stock"}
                      </button>
                    ))}
                  </div>
                  <div className="flex h-[38px] items-center justify-between rounded-[8.4px] border border-(--info-bord) bg-(--info-fond) px-3 text-xs font-semibold text-(--info-texte)">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <Info className="h-4 w-4 shrink-0" />
                      {vente.mode === "leads" ? "Expected Delivered Orders:" : "Leads Needed:"}
                    </span>
                    <span className="text-sm font-extrabold tracking-tight text-(--info-fort)">
                      {entier(vente.mode === "leads" ? r.livrees : Math.ceil(r.leads - 1e-9))}
                    </span>
                  </div>
                  <div className="pt-2">
                    <ChampNombre
                      libelle={vente.mode === "leads" ? "Total Leads" : "Total Stock"}
                      taille="grand"
                      valeur={vente.volume}
                      sansVirgule
                      onChange={(volume) => changerVente({ volume })}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {RACCOURCIS[vente.mode].map(([nom, volume]) => (
                      <button
                        key={nom}
                        onClick={() => changerVente({ volume })}
                        className="flex h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-[8.4px] border border-(--bord) bg-(--champ) leading-none transition-colors hover:bg-(--champ-survol)"
                      >
                        <span className="text-[11px] text-(--gris)">{nom}</span>
                        <span className="text-xs font-bold">{volume}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </Carte>

              <div className="flex flex-1 items-center gap-3.5 rounded-[8.4px] border border-(--avis-bord) bg-(--avis-fond) px-3.5 py-3 text-(--avis-fort) transition-colors duration-300">
                <IconeNiveau className="h-[35px] w-[35px] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[27px] leading-7 font-extrabold tracking-tight">
                    {r.roi <= -0.05 ? "-" : "+"}
                    {Math.abs(r.roi).toFixed(1)}% ROI
                  </p>
                  <p className="mt-2.5 text-[13px] leading-[17px] font-bold tracking-wide uppercase">
                    {titreNiveau}
                  </p>
                  <p className="mt-1 min-h-8 text-[11px] leading-4 text-(--avis-doux)">
                    <strong className="font-bold">{conseil[0]}</strong> {conseil[1]}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-3.5 @5xl:col-span-8">
              <div className="grid grid-cols-1 gap-3.5 @3xl:grid-cols-12">
                <Carte
                  titre="Fees"
                  className={`flex min-w-0 flex-col justify-between gap-3.5 @3xl:col-span-7 ${
                    rappel ? css.appel : ""
                  }`}
                  action={
                    rappel ? (
                      <span className="flex min-w-0 items-center gap-1.5 rounded-[4.2px] bg-[#0265ff]/10 px-2 py-0.5 text-xs font-medium text-(--info-texte)">
                        <Info className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Now enter the fees of this market</span>
                      </span>
                    ) : (
                      fraisModifies && (
                        <button
                          onClick={() => changer({ frais: marche.frais })}
                          className="cursor-pointer text-[11px] font-medium text-(--info-texte) hover:underline"
                        >
                          Default fees
                        </button>
                      )
                    )
                  }
                >
                  {FRAIS.map((rangee) => (
                    <div
                      key={rangee[0][0]}
                      className={`grid gap-2 ${rangee.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}
                    >
                      {rangee.map(([cle, libelle]) => {
                        const pct = cle === "codPct";
                        return (
                          <ChampNombre
                            key={cle}
                            libelle={libelle}
                            taille="petit"
                            avant={pct ? undefined : symbole}
                            apres={pct ? "%" : undefined}
                            valeur={pct ? frais[cle] : versEcran(frais[cle])}
                            onChange={(n) => changerFrais({ [cle]: pct ? n : versReference(n) })}
                          />
                        );
                      })}
                    </div>
                  ))}
                </Carte>

                <Carte titre="Markets" className="min-w-0 @3xl:col-span-5">
                  <div className="mt-2.5 space-y-1.5">
                    {marches.map((m) => {
                      const actif = m.cle === marche.cle;
                      const perso = m.cle === CLE_PERSO;
                      return (
                        <div
                          key={m.cle}
                          className={`flex h-[34px] overflow-hidden rounded-[8.4px] border transition-colors ${
                            actif
                              ? "border-transparent bg-(--bleu) text-white"
                              : "border-(--bord) bg-(--carte) text-(--libelle) hover:bg-(--champ)"
                          }`}
                        >
                          {perso && (
                            <button
                              onClick={() => setFenetre("retrait")}
                              aria-label={`Delete ${m.nom}`}
                              className="flex w-9 shrink-0 cursor-pointer items-center justify-center bg-[#dc2626] text-white hover:bg-[#b91c1c]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setEtat((e) => ({ ...e, marche: m.cle }));
                              if (!perso) setRappel(false);
                            }}
                            aria-pressed={actif}
                            className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-3 text-left text-xs ${
                              actif ? "font-semibold" : "font-medium"
                            }`}
                          >
                            {!perso && (
                              <Image
                                src={`/flags/${m.cle}.svg`}
                                alt=""
                                width={24}
                                height={24}
                                unoptimized
                                className="shrink-0"
                              />
                            )}
                            <span className="min-w-0 flex-1 truncate">{m.nom}</span>
                            <span
                              className={`flex items-center gap-2 ${actif ? "" : "text-(--gris)"}`}
                            >
                              <span className="h-3.5 w-px bg-current opacity-30" />
                              <span className="w-9 font-semibold">{m.devise}</span>
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {!etat.perso && (
                    <button
                      onClick={() => setFenetre("ajout")}
                      className="mt-2.5 h-[34px] w-full cursor-pointer rounded-[8.4px] border border-dashed border-(--bord) bg-(--champ) text-xs font-medium text-(--gris) transition-colors hover:text-(--texte)"
                    >
                      + &nbsp; Custom Market
                    </button>
                  )}
                </Carte>
              </div>

              <div className="grid grid-cols-1 gap-3.5 @3xl:grid-cols-3">
                <Resultat
                  plein
                  titre="Total Net Profit"
                  montant={decouper(r.benefice)}
                  note={
                    vente.mode === "leads"
                      ? `on ${entier(r.leads)} leads`
                      : `for ${entier(vente.volume)} target stock`
                  }
                  Icone={Banknote}
                />
                <Resultat
                  titre="Profit per Order"
                  montant={decouper(r.beneficeParLivree)}
                  note="per delivered order"
                  Icone={ChartPie}
                />
                <Resultat
                  titre="ROAS"
                  montant={{
                    signe: "",
                    symbole: "",
                    entier: `${r.roas.toFixed(2)}x`,
                    decimales: "",
                  }}
                  note="revenue / ad spend"
                  Icone={Rocket}
                />
              </div>

              <section className="grid flex-1 grid-cols-1 gap-6 rounded-[11px] border border-(--bord) bg-(--carte) p-5 @3xl:grid-cols-2">
                <div className="flex flex-col">
                  <h2 className="h-5 text-sm font-bold text-(--titre)">Financial Summary</h2>
                  <div className="flex flex-1 items-center justify-center pt-4">
                    {/* La cle rejoue l'entree de l'anneau a chaque marche. */}
                    <Anneau
                      key={`${marche.cle}-${pret}`}
                      parts={postes.map((p) => ({
                        nom: p.nom,
                        couleur: p.couleur,
                        valeur: p.total,
                      }))}
                      total={argent(r.couts)}
                      argent={argent}
                    />
                  </div>
                </div>

                <div className="flex min-w-0 flex-col border-t border-(--bord) pt-4 text-xs @3xl:border-t-0 @3xl:border-l @3xl:pt-0 @3xl:pl-6">
                  <div className="mb-4 flex justify-between border-b border-(--ligne) pb-1 font-bold">
                    <span className="text-(--libelle)">Total Revenue</span>
                    <span className="text-(--titre)">{argent(r.chiffre)}</span>
                  </div>
                  {postes.map((p, i) => (
                    <div
                      key={p.nom}
                      className={`mb-1 border-(--ligne) ${p.details ? "pb-1" : ""} ${
                        i < postes.length - 1 ? "border-b" : ""
                      }`}
                    >
                      <div className="flex justify-between gap-2 py-1 font-semibold">
                        <span style={{ color: p.couleur }}>
                          {p.nom}{" "}
                          <span className="text-[11px] font-normal text-(--pale)">{p.formule}</span>
                        </span>
                        <span className="shrink-0">{argent(p.total)}</span>
                      </div>
                      {p.details && (
                        <div className="my-0.5 ml-2 space-y-1 border-l-2 border-[#0265ff]/30 py-1 pr-1 pl-3.5 text-[11px] leading-tight">
                          {p.details.map(([nom, formule, montant]) => (
                            <div key={nom} className="flex justify-between gap-2 py-0.5">
                              <span className="text-(--gris)">
                                {nom} <span className="text-(--pale)">{formule}</span>
                              </span>
                              <span className="shrink-0 font-medium text-(--libelle)">
                                {argent(montant)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  <div className="mt-auto grid grid-cols-3 gap-2 pt-3">
                    {(
                      [
                        ["Confirmed Orders", confirmees, "border-[#0265ff]/35 bg-[#0265ff]/10 text-[#0265ff]"],
                        ["Delivered Orders", livrees, "border-[#0c9668]/35 bg-[#0c9668]/10 text-[#0c9668]"],
                        ["Returned Orders", retournees, "border-[#f59e0b]/35 bg-[#f59e0b]/10 text-[#f59e0b]"],
                      ] as const
                    ).map(([nom, nombre, couleur]) => (
                      <div
                        key={nom}
                        className={`flex min-h-[43px] flex-col items-center justify-center gap-1.5 rounded-[7px] border px-1 py-1 ${couleur}`}
                      >
                        <span className="w-full truncate text-center text-[9.5px] leading-tight font-medium">
                          {nom}
                        </span>
                        <span className="text-sm leading-none font-bold">{entier(nombre)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          </div>
          {/* Mention demandee par le service gratuit de taux de change. */}
          <a
            href="https://www.exchangerate-api.com"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 block text-center text-[10px] text-(--pale) hover:underline"
          >
            Rates By Exchange Rate API
          </a>
        </main>
      </div>

      {fenetre === "ajout" && (
        <SimulatorMarketModal onAjouter={ajouterMarche} onFermer={() => setFenetre(null)} />
      )}
      {fenetre === "retrait" && etat.perso && (
        <SimulatorDeleteModal
          nom={etat.perso.nom}
          onSupprimer={retirerMarche}
          onFermer={() => setFenetre(null)}
        />
      )}
    </div>
  );
}
