"use client";

import { Inter } from "next/font/google";
import { useEffect, useRef, useState } from "react";
import {
  Banknote,
  ChartPie,
  CircleAlert,
  CircleCheck,
  DollarSign,
  Info,
  Loader2,
  Rocket,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import PeriodFilter from "./PeriodFilter";
import { Anneau, Carte, ChampNombre, Resultat, type Montant } from "./simulator-ui";
import css from "./simulator.module.css";
import { periodBounds, type Range } from "./useTeamStats";
import { compter, niveauRoi, type Frais, type Niveau } from "@/lib/simulateur";
import {
  FRAIS_DEPART,
  type ChiffresReels,
  type FraisFinance,
} from "@/lib/finance/reel";

/**
 * Finance : le calcul du Simulator, applique aux vraies commandes.
 *
 * Les leads, les confirmations, les livraisons, les retours et le prix
 * paye viennent des commandes de la periode ; la depense publicitaire
 * vient d'Advertising. Seuls les frais se saisissent, comme dans le
 * Simulator, et ils sont gardes pour toute l'equipe.
 */

const inter = Inter({ subsets: ["latin"] });

const NIVEAUX: Record<Niveau, { titre: string; Icone: typeof CircleCheck }> = {
  perte: { titre: "Perte", Icone: TriangleAlert },
  faible: { titre: "Marge faible", Icone: CircleAlert },
  saine: { titre: "Marge saine", Icone: CircleCheck },
  excellente: { titre: "Tres rentable", Icone: TrendingUp },
};

const FRAIS: [keyof Frais, string][][] = [
  [
    ["appelLead", "Appel par lead"],
    ["appelConfirme", "Appel par confirmee"],
    ["appelLivre", "Appel par livree"],
  ],
  [
    ["envoiLivre", "Livraison (livree)"],
    ["envoiRetourne", "Livraison (retour)"],
  ],
  [
    ["preparation", "Preparation / emballage"],
    ["codPct", "Frais COD"],
  ],
];

const nf = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const entier = (n: number) => Math.round(n).toLocaleString("fr-FR");
const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);

function decouper(n: number): Montant {
  const [ent, dec] = nf.format(Math.abs(n)).split(",");
  return { signe: n <= -0.005 ? "-" : "", symbole: "MAD", entier: ent, decimales: `,${dec}` };
}
const argent = (n: number) => `${n <= -0.005 ? "-" : ""}${nf.format(Math.abs(n))} MAD`;

export default function FinancePage() {
  const [range, setRange] = useState<Range>({ label: "Ce mois-ci", custom: null });
  const [chiffres, setChiffres] = useState<ChiffresReels | null>(null);
  const [frais, setFrais] = useState<FraisFinance>(FRAIS_DEPART);
  /** Depense saisie a la main pour cette periode ; `null` : celle d'Advertising. */
  const [pubSaisie, setPubSaisie] = useState<number | null>(null);
  const [cle, setCle] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [sauvegarde, setSauvegarde] = useState<"" | "attente" | "ok" | "echec">("");
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { from, to, fromDay, toDay } = periodBounds(range);
  const demande = `${from ?? ""}|${to ?? ""}`;
  const chargement = cle !== demande;

  useEffect(() => {
    let annule = false;
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (fromDay) params.set("fromDay", fromDay);
    if (toDay) params.set("toDay", toDay);
    fetch(`/api/finance/reel?${params}`, { signal: AbortSignal.timeout(60_000) })
      .then(async (res) => {
        const corps = await res.json();
        if (!res.ok) throw new Error(corps.error ?? "Chiffres indisponibles.");
        return corps as { chiffres: ChiffresReels; frais: FraisFinance };
      })
      .then((corps) => {
        if (annule) return;
        setChiffres(corps.chiffres);
        // Les frais ne sont repris du serveur qu'au premier chargement :
        // ensuite, ce qui est a l'ecran est plus recent.
        setFrais((f) => (cle === null ? corps.frais : f));
        setPubSaisie(null);
        setErreur(null);
      })
      .catch((err) => {
        if (!annule) {
          setErreur(err instanceof Error ? err.message : "Chiffres indisponibles.");
        }
      })
      .finally(() => {
        if (!annule) setCle(demande);
      });
    return () => {
      annule = true;
    };
    // `cle` n'est lu que pour savoir si c'est le premier chargement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demande, fromDay, toDay]);

  /** Les frais partent au serveur une seconde apres la derniere frappe. */
  function changerFrais(morceau: Partial<FraisFinance>) {
    const suivants = { ...frais, ...morceau };
    setFrais(suivants);
    setSauvegarde("attente");
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/finance/frais", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(suivants),
        });
        setSauvegarde(res.ok ? "ok" : "echec");
      } catch {
        setSauvegarde("echec");
      }
    }, 1000);
  }

  const c = chiffres ?? {
    leads: 0, confirmees: 0, livrees: 0, retournees: 0, enRoute: 0, chiffre: 0, pub: 0,
  };
  const pubHt = pubSaisie ?? c.pub;
  const r = compter({ ...c, pubHt }, frais, frais);
  const niveau = niveauRoi(r.roi);
  const { titre: titreNiveau, Icone: IconeNiveau } = NIVEAUX[niveau];
  const fraisModifies = (Object.keys(FRAIS_DEPART) as (keyof FraisFinance)[]).some(
    (k) => frais[k] !== FRAIS_DEPART[k]
  );
  // Les colis encore en route n'ont ni rapporte ni coute leur livraison :
  // le taux de livraison ne se juge que sur ceux dont on connait le sort.
  const termines = c.livrees + c.retournees;

  const fois = (nombre: number, prix: number) => `(${entier(nombre)} × ${argent(prix)})`;
  const postes: {
    nom: string;
    formule?: string;
    total: number;
    couleur: string;
    details?: [string, string, number][];
  }[] = [
    {
      nom: "Publicite",
      total: r.pub,
      couleur: "#3b82f6",
      details: [
        ["Depense", pubSaisie === null ? "(Advertising)" : "(saisie)", r.pubHt],
        ["TVA pub", `(${frais.tvaPubPct}%)`, r.pubTva],
      ],
    },
    {
      nom: "Centre d'appel",
      total: r.appels,
      couleur: "#f59e0b",
      details: [
        ["Par lead", fois(c.leads, frais.appelLead), r.appelLead],
        ["Par confirmee", fois(c.confirmees, frais.appelConfirme), r.appelConfirme],
        ["Par livree", fois(c.livrees, frais.appelLivre), r.appelLivre],
      ],
    },
    {
      nom: "Livraison",
      total: r.envois,
      couleur: "#0c9668",
      details: [
        ["Livrees", fois(c.livrees, frais.envoiLivre), r.envoiLivre],
        ["Retours", fois(c.retournees, frais.envoiRetourne), r.envoiRetourne],
      ],
    },
    {
      nom: "Preparation",
      formule: fois(c.confirmees, frais.preparation),
      total: r.preparation,
      couleur: "#02d2f5",
    },
    { nom: "Frais COD", formule: `(${frais.codPct}%)`, total: r.cod, couleur: "#8b5cf6" },
    {
      nom: "Produit",
      formule: fois(c.livrees, frais.coutProduit),
      total: r.produit,
      couleur: "#ec4899",
    },
  ];

  const taux: [string, number, string][] = [
    ["Taux de confirmation", pct(c.confirmees, c.leads), `${entier(c.confirmees)} / ${entier(c.leads)} leads`],
    ["Taux de livraison", pct(c.livrees, termines), `${entier(c.livrees)} / ${entier(termines)} colis termines`],
  ];

  return (
    <div
      className={`${css.page} ${inter.className} min-w-0 flex-1 overflow-y-auto`}
      data-sombre={false}
      data-niveau={niveau}
    >
      <div className="@container">
        <header className="border-b border-(--bord) bg-(--entete)">
          <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-3 @3xl:px-6">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[11px] bg-linear-to-b from-[#408ff3] to-[#0265ff]">
                <DollarSign className="h-7 w-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl leading-tight font-black tracking-tight text-(--titre)">
                  Finance
                </h1>
                <p className="text-xs font-medium text-(--gris)">
                  Le calcul du Simulator, sur vos vraies commandes.
                </p>
              </div>
            </div>
            <PeriodFilter range={range} onChange={setRange} />
          </div>
        </header>

        <main className="mx-auto max-w-[1360px] p-4 @3xl:p-6">
          {erreur && (
            <p className="mb-3.5 flex items-start gap-2 rounded-[8.4px] border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {erreur}
            </p>
          )}

          <div className="grid grid-cols-1 gap-3.5 @5xl:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-[11px] @5xl:col-span-4">
              <Carte
                titre="Vos vrais chiffres"
                action={
                  chargement && <Loader2 className="h-4 w-4 animate-spin text-(--gris)" />
                }
              >
                <div className="mt-4 space-y-4">
                  {taux.map(([nom, valeur, detail]) => (
                    <div key={nom}>
                      <div className="mb-1.5 flex items-baseline justify-between text-xs">
                        <span className="font-medium text-(--libelle)">{nom}</span>
                        <span className="font-bold text-(--titre)">{valeur.toFixed(1)}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-(--champ)">
                        <div
                          className="h-full rounded-full bg-(--bleu) transition-all duration-500"
                          style={{ width: `${Math.min(100, valeur)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-(--gris)">{detail}</p>
                    </div>
                  ))}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {(
                      [
                        ["Prix moyen paye", c.livrees > 0 ? argent(c.chiffre / c.livrees) : "--"],
                        ["Cout par lead", c.leads > 0 ? argent(pubHt / c.leads) : "--"],
                      ] as const
                    ).map(([nom, valeur]) => (
                      <div key={nom} className="rounded-[8.4px] bg-(--champ) px-3 py-2">
                        <p className="text-[11px] text-(--gris)">{nom}</p>
                        <p className="font-bold text-(--titre)">{valeur}</p>
                      </div>
                    ))}
                  </div>
                  <ChampNombre
                    libelle="Cout du produit (par commande livree)"
                    avant="MAD"
                    valeur={frais.coutProduit}
                    onChange={(coutProduit) => changerFrais({ coutProduit })}
                  />
                  <div className="grid grid-cols-2 items-start gap-2">
                    <div className="min-w-0">
                      <ChampNombre
                        libelle="Depense pub"
                        avant="MAD"
                        valeur={pubHt}
                        onChange={(n) => setPubSaisie(n)}
                      />
                      <p className="mt-1 text-[11px] leading-[15px] text-(--gris)">
                        {pubSaisie === null ? (
                          "Releve dans Advertising"
                        ) : (
                          <button
                            onClick={() => setPubSaisie(null)}
                            className="cursor-pointer font-medium text-(--info-texte) hover:underline"
                          >
                            Reprendre Advertising ({argent(c.pub)})
                          </button>
                        )}
                      </p>
                    </div>
                    <ChampNombre
                      libelle="TVA pub"
                      apres="%"
                      valeur={frais.tvaPubPct}
                      onChange={(tvaPubPct) => changerFrais({ tvaPubPct })}
                    />
                  </div>
                </div>

                {c.enRoute > 0 && (
                  <div className="mt-5 flex items-start gap-1.5 rounded-[8.4px] border border-(--info-bord) bg-(--info-fond) px-3 py-2 text-[11px] leading-4 text-(--info-texte)">
                    <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>{entier(c.enRoute)} colis encore en route</strong> : ils
                      ne comptent ni dans le revenu ni dans la livraison tant
                      qu&apos;ils ne sont pas livres ou revenus.
                    </span>
                  </div>
                )}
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
                  <p className="mt-1 text-[11px] leading-4 text-(--avis-doux)">
                    Cout par lead maximum avant de perdre de l&apos;argent :{" "}
                    <strong>{r.coutLeadMax > 0.0001 ? argent(r.coutLeadMax) : "--"}</strong>
                  </p>
                </div>
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-3.5 @5xl:col-span-8">
              <Carte
                titre="Frais"
                className="flex min-w-0 flex-col gap-3.5"
                action={
                  <span className="flex items-center gap-3 text-[11px] font-medium">
                    {sauvegarde === "attente" && <span className="text-(--gris)">Enregistrement...</span>}
                    {sauvegarde === "ok" && <span className="text-emerald-600">Enregistre</span>}
                    {sauvegarde === "echec" && <span className="text-red-600">Non enregistre</span>}
                    {fraisModifies && (
                      <button
                        onClick={() => changerFrais(FRAIS_DEPART)}
                        className="cursor-pointer text-(--info-texte) hover:underline"
                      >
                        Frais de depart
                      </button>
                    )}
                  </span>
                }
              >
                {FRAIS.map((rangee) => (
                  <div
                    key={rangee[0][0]}
                    className={`grid gap-2 ${rangee.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}
                  >
                    {rangee.map(([cleFrais, libelle]) => {
                      const enPct = cleFrais === "codPct";
                      return (
                        <ChampNombre
                          key={cleFrais}
                          libelle={libelle}
                          taille="petit"
                          avant={enPct ? undefined : "MAD"}
                          apres={enPct ? "%" : undefined}
                          valeur={frais[cleFrais]}
                          onChange={(n) => changerFrais({ [cleFrais]: n })}
                        />
                      );
                    })}
                  </div>
                ))}
              </Carte>

              <div className="grid grid-cols-1 gap-3.5 @3xl:grid-cols-3">
                <Resultat
                  plein
                  titre="Benefice net"
                  montant={decouper(r.benefice)}
                  note={`sur ${entier(c.leads)} leads`}
                  Icone={Banknote}
                />
                <Resultat
                  titre="Benefice par commande"
                  montant={decouper(r.beneficeParLivree)}
                  note="par commande livree"
                  Icone={ChartPie}
                />
                <Resultat
                  titre="ROAS"
                  montant={{ signe: "", symbole: "", entier: `${r.roas.toFixed(2)}x`, decimales: "" }}
                  note="revenu / publicite"
                  Icone={Rocket}
                />
              </div>

              <section className="grid flex-1 grid-cols-1 gap-6 rounded-[11px] border border-(--bord) bg-(--carte) p-5 @3xl:grid-cols-2">
                <div className="flex flex-col">
                  <h2 className="h-5 text-sm font-bold text-(--titre)">Resume financier</h2>
                  <div className="flex flex-1 items-center justify-center pt-4">
                    <Anneau
                      key={cle ?? ""}
                      parts={postes.map((p) => ({ nom: p.nom, couleur: p.couleur, valeur: p.total }))}
                      total={argent(r.couts)}
                      argent={argent}
                    />
                  </div>
                </div>

                <div className="flex min-w-0 flex-col border-t border-(--bord) pt-4 text-xs @3xl:border-t-0 @3xl:border-l @3xl:pt-0 @3xl:pl-6">
                  <div className="mb-4 flex justify-between border-b border-(--ligne) pb-1 font-bold">
                    <span className="text-(--libelle)">Revenu (commandes livrees)</span>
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
                        ["Confirmees", c.confirmees, "border-[#0265ff]/35 bg-[#0265ff]/10 text-[#0265ff]"],
                        ["Livrees", c.livrees, "border-[#0c9668]/35 bg-[#0c9668]/10 text-[#0c9668]"],
                        ["Retours", c.retournees, "border-[#f59e0b]/35 bg-[#f59e0b]/10 text-[#f59e0b]"],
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
        </main>
      </div>
    </div>
  );
}
