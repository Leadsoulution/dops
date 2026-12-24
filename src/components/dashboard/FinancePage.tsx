"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  DollarSign,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import PeriodFilter from "./PeriodFilter";
import { periodBounds, type Range } from "./useTeamStats";
import ChargesPanel from "./finance/ChargesPanel";
import DepenseModal from "./finance/DepenseModal";
import { LineChart, StackedBars } from "./finance/FinanceCharts";
import {
  COULEURS,
  fois,
  jourCourt,
  jourLong,
  libelleGroupe,
  mad,
  nombre,
  pct,
  periodeTexte,
  type Listes,
} from "./finance/format";
import {
  BASES,
  calculer,
  evolution,
  FINANCE_DEBUT,
  PLATEFORMES,
  regrouper,
  type Calcul,
  type Depense,
  type Groupement,
  type JourCalcule,
} from "@/lib/finance/profit";
import type { Groupe, Resume } from "@/lib/supabase/finance";

/**
 * Finance : le profit reel.
 *
 * Les commandes viennent de la base, agregees par le serveur et
 * rattachees a leur date de creation ; les taux sont ceux de la partie
 * Confirmation. Les charges et les depenses sont celles que
 * l'administrateur a saisies, rien n'est suppose. Le calcul lui-meme
 * (`lib/finance/profit.ts`) reprend la logique du Simulator.
 */

const RANGES = [
  "Aujourd'hui",
  "Hier",
  "7 derniers jours",
  "Cette semaine",
  "Ce mois-ci",
  "Cette annee",
  "Maximum",
  "Personnalisee",
];

const GROUPEMENTS: { id: Groupement; label: string }[] = [
  { id: "jour", label: "Jour" },
  { id: "semaine", label: "Semaine" },
  { id: "mois", label: "Mois" },
  { id: "annee", label: "Annee" },
];

type Onglet = "produit" | "source" | "ville" | "agent";

const carte = "rounded-xl border border-gray-200 bg-white p-4";
const titre = "text-h3 font-semibold text-gray-900";
const boutonSecondaire =
  "flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50";
const boutonPrincipal =
  "flex items-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-gray-800 disabled:opacity-50";

function Evolution({ valeur, inverse = false }: { valeur: number | null; inverse?: boolean }) {
  if (valeur === null) return <span className="text-[11.5px] text-gray-400">— vs periode prec.</span>;
  const bon = inverse ? valeur <= 0 : valeur >= 0;
  return (
    <span className={`text-[11.5px] font-medium ${bon ? "text-green-600" : "text-red-600"}`}>
      {valeur >= 0 ? "+" : ""}
      {Math.round(valeur)} % <span className="font-normal text-gray-400">vs periode prec.</span>
    </span>
  );
}

function Kpi({
  label,
  valeur,
  evo,
  inverse,
  sous,
}: {
  label: string;
  valeur: string;
  evo?: number | null;
  inverse?: boolean;
  sous?: string;
}) {
  return (
    <div className={carte}>
      <p className="text-[12px] font-medium text-gray-500">{label}</p>
      <p className="mt-1 truncate text-[20px] font-semibold text-gray-900">{valeur}</p>
      {sous && <p className="truncate text-[11.5px] text-gray-500">{sous}</p>}
      {evo !== undefined && <Evolution valeur={evo} inverse={inverse} />}
    </div>
  );
}

function Bandeau({
  ton,
  children,
  action,
}: {
  ton: "amber" | "red" | "sky";
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const couleurs = {
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    red: "border-red-200 bg-red-50 text-red-700",
    sky: "border-sky-200 bg-sky-50 text-sky-800",
  }[ton];
  return (
    <div className={`flex flex-wrap items-start gap-2 rounded-xl border px-4 py-2.5 text-[12.5px] ${couleurs}`}>
      {ton === "sky" ? <Truck className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

function liste(items: string[], max = 8): string {
  return items.length > max ? `${items.slice(0, max).join(", ")}… (+${items.length - max})` : items.join(", ");
}

/** Le detail d'une charge : "215 x 15 MAD", un terme par montant. */
function detail(segments: { nombre: number; montant: number }[], fixe: boolean): string {
  if (segments.length === 0) return "A renseigner";
  return segments
    .map((s) =>
      fixe
        ? `${s.nombre} j sur ${nombre(s.montant)} MAD/mois`
        : `${nombre(s.nombre)} × ${s.montant.toLocaleString("fr-FR")} MAD`
    )
    .join(" + ");
}

/** CSV lisible par Excel en francais : point-virgule, virgule decimale. */
function telechargerCsv(nom: string, lignes: (string | number)[][]) {
  const cellule = (v: string | number) => {
    const t = typeof v === "number" ? String(Math.round(v * 100) / 100).replace(".", ",") : v;
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const csv = "\uFEFF" + lignes.map((l) => l.map(cellule).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.click();
  URL.revokeObjectURL(url);
}

export default function FinancePage() {
  const [range, setRange] = useState<Range>({ label: "Ce mois-ci", custom: null });
  const [groupement, setGroupement] = useState<Groupement>("jour");
  const [essai, setEssai] = useState(0);
  const [etat, setEtat] = useState<{ key: string; data: Resume | null; error: string | null } | null>(null);
  const [panneau, setPanneau] = useState(false);
  const [saisie, setSaisie] = useState<{ type: "pub" | "autre"; depense?: Depense } | null>(null);
  const [onglet, setOnglet] = useState<Onglet>("produit");

  const { fromDay, toDay } = periodBounds(range);
  const key = `${fromDay ?? ""}|${toDay ?? ""}|${essai}`;

  useEffect(() => {
    let annule = false;
    const [debut, fin] = key.split("|");
    const params = new URLSearchParams();
    if (debut) params.set("fromDay", debut);
    if (fin) params.set("toDay", fin);
    fetch(`/api/finance/resume?${params}`, { signal: AbortSignal.timeout(60_000) })
      .then(async (res) => {
        const data = await res.json().catch(() => ({ error: "Reponse illisible." }));
        if (annule) return;
        if (!res.ok || data.error) setEtat({ key, data: null, error: data.error ?? "Erreur inattendue." });
        else setEtat({ key, data: data as Resume, error: null });
      })
      .catch(() => {
        if (!annule) setEtat({ key, data: null, error: "Le serveur ne repond pas. Reessayez dans une minute." });
      });
    return () => {
      annule = true;
    };
  }, [key]);

  const chargement = etat?.key !== key;
  // Pendant le calcul d'une nouvelle periode, l'ancienne reste affichee.
  const data = etat?.data ?? null;
  const erreur = chargement ? null : (etat?.error ?? null);

  /** Apres une ecriture : le profit se recalcule aussitot, sans relire les commandes. */
  function majListes(l: Listes) {
    setEtat((e) => (e && e.data ? { ...e, data: { ...e.data, ...l } } : e));
  }

  const calc = useMemo(
    () => (data ? calculer(data.jours, data.charges, data.depenses, data.debut, data.fin) : null),
    [data]
  );
  const prec = useMemo(
    () =>
      data
        ? calculer(data.joursPrecedents, data.charges, data.depenses, data.precedente.debut, data.precedente.fin)
        : null,
    [data]
  );

  return (
    <div className="scrollbar-hide flex-1 overflow-y-auto bg-gray-50 px-4 py-4 lg:px-6 lg:py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100">
            <DollarSign className="h-4 w-4 text-gray-600" />
          </div>
          <div>
            <h1 className="text-h1 font-semibold text-gray-900">Finance</h1>
            {data && (
              <p className="text-[12px] text-gray-500">
                {data.debut <= data.fin ? periodeTexte(data.debut, data.fin) : "Aucun jour suivi sur cette periode"}
                {" · "}commandes a partir du {jourLong(FINANCE_DEBUT)}
              </p>
            )}
          </div>
          {chargement && data && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
        </div>
        <div className="flex gap-2">
          <button onClick={() => setSaisie({ type: "pub" })} className={boutonPrincipal} disabled={!data}>
            <Plus className="h-3.5 w-3.5" /> Ajouter une depense
          </button>
          <button onClick={() => setPanneau(true)} className={boutonSecondaire} disabled={!data}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Charges
          </button>
        </div>
      </div>

      <div className="mt-4">
        <PeriodFilter range={range} onChange={setRange} ranges={RANGES} />
      </div>

      {erreur && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-700">
          <AlertTriangle className="h-4 w-4" /> {erreur}
          <button onClick={() => setEssai((n) => n + 1)} className="ml-auto flex items-center gap-1.5 font-medium underline">
            <RefreshCw className="h-3.5 w-3.5" /> Reessayer
          </button>
        </div>
      )}

      {!data && !erreur && (
        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-20 text-[13px] text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Calcul du profit...
        </div>
      )}

      {data && calc && prec && (
        <Contenu
          data={data}
          calc={calc}
          prec={prec}
          groupement={groupement}
          setGroupement={setGroupement}
          onglet={onglet}
          setOnglet={setOnglet}
          ouvrirCharges={() => setPanneau(true)}
          ajouterPub={() => setSaisie({ type: "pub" })}
        />
      )}

      {panneau && data && (
        <ChargesPanel
          charges={data.charges}
          depenses={data.depenses}
          onListes={majListes}
          onAjouter={(type) => setSaisie({ type })}
          onModifier={(d) => setSaisie({ type: d.type, depense: d })}
          onClose={() => setPanneau(false)}
        />
      )}
      {saisie && (
        <DepenseModal
          initiale={saisie.depense}
          typeInitial={saisie.type}
          onClose={() => setSaisie(null)}
          onSaved={majListes}
        />
      )}
    </div>
  );
}

type Categorie = { id: string; nom: string; couleur: string; valeur: (g: JourCalcule) => number };

function Contenu({
  data,
  calc,
  prec,
  groupement,
  setGroupement,
  onglet,
  setOnglet,
  ouvrirCharges,
  ajouterPub,
}: {
  data: Resume;
  calc: Calcul;
  prec: Calcul;
  groupement: Groupement;
  setGroupement: (g: Groupement) => void;
  onglet: Onglet;
  setOnglet: (o: Onglet) => void;
  ouvrirCharges: () => void;
  ajouterPub: () => void;
}) {
  const t = calc.totaux;
  const groupes = regrouper(calc.parJour, groupement);
  const labels = groupes.map((g) => libelleGroupe(g.jour, groupement));
  const vide = t.leads === 0 && t.livrees === 0 && calc.totalCharges === 0;
  const nbZero = data.livreesSansMontant.length;

  // Les categories de charges : les charges actives, puis Ad Spend et Autres.
  const categories: Categorie[] = [
    ...calc.lignes.map((l, i) => ({
      id: l.id,
      nom: l.nom,
      couleur: COULEURS[i % COULEURS.length],
      valeur: (g: JourCalcule) => g.charges[l.id] ?? 0,
    })),
    { id: "pub", nom: "Ad Spend", couleur: "#ef4444", valeur: (g: JourCalcule) => g.adSpend },
    { id: "autres", nom: "Autres", couleur: "#64748b", valeur: (g: JourCalcule) => g.autres },
  ];

  const lignesCharges = [
    ...calc.lignes.map((l, i) => ({
      nom: l.nom,
      couleur: COULEURS[i % COULEURS.length],
      calcul: l.segments.length
        ? `${detail(l.segments, l.base === "fixe")} (${BASES.find((b) => b.id === l.base)?.label})`
        : "A renseigner",
      aRenseigner: l.nonRenseignee,
      total: l.total,
    })),
    {
      nom: "Ad Spend",
      couleur: "#ef4444",
      calcul:
        Object.entries(calc.pubParPlateforme)
          .map(([p, v]) => `${PLATEFORMES.find((x) => x.id === p)?.label} ${mad(v ?? 0)}`)
          .join(" · ") || "Aucune saisie",
      aRenseigner: false,
      total: calc.adSpend,
    },
    {
      nom: "Autres",
      couleur: "#64748b",
      calcul: Object.entries(calc.autresParLibelle).map(([l, v]) => `${l} ${mad(v)}`).join(" · ") || "Aucune saisie",
      aRenseigner: false,
      total: calc.autres,
    },
  ];

  const profitPositif = calc.profit >= 0;

  return (
    <div className="mt-4 space-y-4">
      <div className="space-y-2">
        {t.enCours > 0 && (
          <Bandeau ton="sky">
            {nombre(t.enCours)} commande{t.enCours > 1 ? "s" : ""} en cours de livraison, le profit peut encore changer.
          </Bandeau>
        )}
        {calc.chargesNonRenseignees.length > 0 && (
          <Bandeau
            ton="amber"
            action={
              <button onClick={ouvrirCharges} className="font-medium underline">
                Renseigner
              </button>
            }
          >
            Charge non renseignee, profit surestime : {calc.chargesNonRenseignees.join(", ")}.
          </Bandeau>
        )}
        {calc.joursSansPub.length > 0 && (
          <Bandeau
            ton="amber"
            action={
              <button onClick={ajouterPub} className="font-medium underline">
                Ajouter l&apos;Ad Spend
              </button>
            }
          >
            {calc.joursSansPub.length} jour{calc.joursSansPub.length > 1 ? "s" : ""} avec des commandes mais sans Ad Spend :{" "}
            {liste(calc.joursSansPub.map(jourCourt))}.
          </Bandeau>
        )}
        {nbZero > 0 && (
          <Bandeau ton="red">
            {nbZero} commande{nbZero > 1 ? "s" : ""} livree{nbZero > 1 ? "s" : ""} a 0 MAD, sans effet sur le CA :{" "}
            {liste(data.livreesSansMontant, 12)}.
          </Bandeau>
        )}
      </div>

      {vide && (
        <div className="rounded-xl border border-gray-200 bg-white px-4 py-10 text-center text-[13px] text-gray-400">
          {data.debut > data.fin
            ? `La page Finance compte les commandes a partir du ${jourLong(FINANCE_DEBUT)}.`
            : "Aucune commande ni charge sur cette periode."}
        </div>
      )}

      {/* KPI */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <div
          className={`col-span-2 rounded-xl border p-4 md:col-span-1 ${
            profitPositif ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"
          }`}
        >
          <p className={`text-[12px] font-medium ${profitPositif ? "text-green-700" : "text-red-700"}`}>Profit net</p>
          <p className={`mt-1 truncate text-[24px] font-bold ${profitPositif ? "text-green-700" : "text-red-700"}`}>
            {mad(calc.profit)}
          </p>
          <Evolution valeur={evolution(calc.profit, prec.profit)} />
        </div>
        <Kpi label="Chiffre d'affaires" valeur={mad(t.ca)} evo={evolution(t.ca, prec.totaux.ca)} sous={`${nombre(t.livrees)} livrees`} />
        <Kpi label="Total charges" valeur={mad(calc.totalCharges)} evo={evolution(calc.totalCharges, prec.totalCharges)} inverse />
        <Kpi label="Profit par livree" valeur={mad(calc.profitParLivree)} evo={evolution(calc.profitParLivree, prec.profitParLivree)} />
        <Kpi
          label="ROAS"
          valeur={fois(calc.roas)}
          evo={evolution(calc.roas, prec.roas)}
          sous={`CPL ${mad(calc.cpl)} · pub/livree ${mad(calc.pubParLivree)}`}
        />
        <Kpi label="ROI" valeur={pct(calc.roi)} evo={evolution(calc.roi, prec.roi)} sous="profit / total charges" />
      </div>

      {/* Volumes et taux */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        <Kpi label="Leads" valeur={nombre(t.leads)} evo={evolution(t.leads, prec.totaux.leads)} />
        <Kpi label="Confirmees" valeur={nombre(t.confirmees)} evo={evolution(t.confirmees, prec.totaux.confirmees)} />
        <Kpi label="Livrees" valeur={nombre(t.livrees)} evo={evolution(t.livrees, prec.totaux.livrees)} />
        <Kpi label="Retours" valeur={nombre(t.retournees)} evo={evolution(t.retournees, prec.totaux.retournees)} inverse />
        <Kpi label="En cours" valeur={nombre(t.enCours)} />
        <Kpi
          label="Taux de confirmation"
          valeur={pct(calc.tauxConfirmation)}
          sous={`${nombre(t.confirmees)} / ${nombre(t.leads)}`}
          evo={evolution(calc.tauxConfirmation, prec.tauxConfirmation)}
        />
        <Kpi
          label="Taux de livraison final Speedaf"
          valeur={pct(calc.tauxLivraison)}
          sous={`${nombre(t.speedafLivrees)} / ${nombre(t.speedafLivrees + t.speedafRetournees)} abouties`}
          evo={evolution(calc.tauxLivraison, prec.tauxLivraison)}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-medium text-gray-500">Regrouper par</span>
        <div className="flex rounded-lg bg-gray-100 p-1">
          {GROUPEMENTS.map((g) => (
            <button
              key={g.id}
              onClick={() => setGroupement(g.id)}
              className={`rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors ${
                groupement === g.id ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <div className={carte}>
        <h3 className={`${titre} mb-3`}>CA, charges et profit net</h3>
        <LineChart
          labels={labels}
          format={mad}
          series={[
            { name: "CA", color: "#2563eb", data: groupes.map((g) => g.ca) },
            { name: "Charges", color: "#f59e0b", data: groupes.map((g) => g.totalCharges) },
            { name: "Profit net", color: "#16a34a", data: groupes.map((g) => g.profit) },
          ]}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className={carte}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className={titre}>Charges par categorie</h3>
            <button onClick={ouvrirCharges} className="text-[12.5px] font-medium text-gray-600 underline">
              Modifier
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-gray-100 text-left text-[11.5px] text-gray-500">
                  <th className="py-2 pr-3 font-medium">Categorie</th>
                  <th className="py-2 pr-3 font-medium">Calcul</th>
                  <th className="py-2 pr-3 text-right font-medium">Montant</th>
                  <th className="py-2 text-right font-medium">%</th>
                </tr>
              </thead>
              <tbody>
                {lignesCharges.map((r) => (
                  <tr key={r.nom} className="border-b border-gray-50 last:border-0">
                    <td className="whitespace-nowrap py-2 pr-3 font-medium text-gray-900">
                      <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: r.couleur }} />
                      {r.nom}
                    </td>
                    <td className={`py-2 pr-3 ${r.aRenseigner ? "text-amber-700" : "text-gray-500"}`}>{r.calcul}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right font-semibold text-gray-900">{mad(r.total)}</td>
                    <td className="whitespace-nowrap py-2 text-right text-gray-500">
                      {calc.totalCharges > 0 ? pct((r.total / calc.totalCharges) * 100) : "—"}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-gray-200">
                  <td className="py-2 pr-3 font-semibold text-gray-900" colSpan={2}>
                    Total
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right font-bold text-gray-900">{mad(calc.totalCharges)}</td>
                  <td className="py-2 text-right text-gray-500">{calc.totalCharges > 0 ? "100 %" : "—"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div className={carte}>
          <h3 className={`${titre} mb-3`}>Charges dans le temps</h3>
          <StackedBars
            labels={labels}
            format={mad}
            series={categories.map((c) => ({ name: c.nom, color: c.couleur, data: groupes.map(c.valeur) }))}
          />
        </div>
      </div>

      <div className={carte}>
        <h3 className={`${titre} mb-3`}>Taux de confirmation et de livraison finale Speedaf</h3>
        <LineChart
          labels={labels}
          format={(n) => pct(n)}
          series={[
            {
              name: "Confirmation",
              color: "#8b5cf6",
              data: groupes.map((g) => (g.leads > 0 ? Math.round((g.confirmees / g.leads) * 100) : null)),
            },
            {
              name: "Livraison finale Speedaf",
              color: "#0ea5e9",
              data: groupes.map((g) => {
                const abouties = g.speedafLivrees + g.speedafRetournees;
                return abouties > 0 ? Math.round((g.speedafLivrees / abouties) * 100) : null;
              }),
            },
          ]}
        />
      </div>

      <TableauPeriodes data={data} calc={calc} groupes={groupes} groupement={groupement} categories={categories} />

      <Statistiques data={data} onglet={onglet} setOnglet={setOnglet} />
    </div>
  );
}

function TableauPeriodes({
  data,
  calc,
  groupes,
  groupement,
  categories,
}: {
  data: Resume;
  calc: Calcul;
  groupes: JourCalcule[];
  groupement: Groupement;
  categories: Categorie[];
}) {
  const t = calc.totaux;
  const entetes = ["Periode", "Leads", "Confirmees", "Livrees", "CA", ...categories.map((c) => c.nom), "Profit"];
  const ligne = (g: JourCalcule, label: string): (string | number)[] => [
    label,
    g.leads,
    g.confirmees,
    g.livrees,
    g.ca,
    ...categories.map((c) => c.valeur(g)),
    g.profit,
  ];
  const total: (string | number)[] = [
    "Total",
    t.leads,
    t.confirmees,
    t.livrees,
    t.ca,
    ...calc.lignes.map((l) => l.total),
    calc.adSpend,
    calc.autres,
    calc.profit,
  ];
  const cellule = (v: string | number, i: number) => (typeof v === "string" ? v : i <= 3 ? nombre(v) : mad(v));
  const nom = GROUPEMENTS.find((g) => g.id === groupement)?.label.toLowerCase();

  return (
    <div className={carte}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className={titre}>Detail par {nom}</h3>
        <button
          onClick={() =>
            telechargerCsv(`finance-${data.debut}-${data.fin}-par-${groupement}.csv`, [
              entetes,
              ...groupes.map((g) => ligne(g, g.jour)),
              total,
            ])
          }
          className={boutonSecondaire}
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>
      <div className="max-h-[460px] overflow-auto">
        <table className="w-full whitespace-nowrap text-[12.5px]">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-gray-100 text-[11.5px] text-gray-500">
              {entetes.map((e, i) => (
                <th key={`${e}-${i}`} className={`py-2 pr-4 font-medium ${i === 0 ? "text-left" : "text-right"}`}>
                  {e}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...groupes].reverse().map((g) => (
              <tr key={g.jour} className="border-b border-gray-50">
                {ligne(g, libelleGroupe(g.jour, groupement)).map((v, i) => (
                  <td
                    key={i}
                    className={`py-1.5 pr-4 ${i === 0 ? "text-left font-medium text-gray-900" : "text-right text-gray-700"} ${
                      i === entetes.length - 1
                        ? (v as number) >= 0
                          ? "font-semibold text-green-700"
                          : "font-semibold text-red-600"
                        : ""
                    }`}
                  >
                    {cellule(v, i)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-white">
            <tr className="border-t border-gray-200 font-semibold text-gray-900">
              {total.map((v, i) => (
                <td key={i} className={`py-2 pr-4 ${i === 0 ? "text-left" : "text-right"}`}>
                  {cellule(v, i)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function Statistiques({
  data,
  onglet,
  setOnglet,
}: {
  data: Resume;
  onglet: Onglet;
  setOnglet: (o: Onglet) => void;
}) {
  const [tout, setTout] = useState(false);
  const sources: Record<Onglet, { label: string; lignes: Groupe[] }> = {
    produit: { label: "Produit", lignes: data.parProduit },
    source: { label: "Source", lignes: data.parSource },
    ville: { label: "Ville", lignes: data.parVille },
    agent: { label: "Agent", lignes: data.parAgent },
  };
  const { label, lignes } = sources[onglet];
  const visibles = tout ? lignes : lignes.slice(0, 15);

  return (
    <div className={carte}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className={titre}>Statistiques</h3>
        <div className="flex rounded-lg bg-gray-100 p-1">
          {(Object.keys(sources) as Onglet[]).map((o) => (
            <button
              key={o}
              onClick={() => {
                setOnglet(o);
                setTout(false);
              }}
              className={`rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors ${
                onglet === o ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {sources[o].label}
            </button>
          ))}
        </div>
      </div>
      {lignes.length === 0 ? (
        <p className="py-6 text-center text-[12.5px] text-gray-400">Aucune commande sur cette periode.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-[12.5px]">
            <thead>
              <tr className="border-b border-gray-100 text-[11.5px] text-gray-500">
                <th className="py-2 pr-4 text-left font-medium">{label}</th>
                <th className="py-2 pr-4 text-right font-medium">Commandes</th>
                <th className="py-2 pr-4 text-right font-medium">Confirmees</th>
                <th className="py-2 pr-4 text-right font-medium">Livrees</th>
                <th className="py-2 pr-4 text-right font-medium">Taux conf.</th>
                <th className="py-2 pr-4 text-right font-medium">Livraison finale Speedaf</th>
                <th className="py-2 text-right font-medium">CA</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((g) => (
                <tr key={g.nom} className="border-b border-gray-50 last:border-0">
                  <td className="max-w-[220px] truncate py-1.5 pr-4 font-medium text-gray-900" title={g.nom}>
                    {g.nom}
                  </td>
                  <td className="py-1.5 pr-4 text-right text-gray-700">{nombre(g.commandes)}</td>
                  <td className="py-1.5 pr-4 text-right text-gray-700">{nombre(g.confirmees)}</td>
                  <td className="py-1.5 pr-4 text-right text-gray-700">{nombre(g.livrees)}</td>
                  <td className="py-1.5 pr-4 text-right text-gray-700">
                    {pct(g.commandes > 0 ? (g.confirmees / g.commandes) * 100 : null)}
                  </td>
                  <td className="py-1.5 pr-4 text-right text-gray-700">
                    {pct(
                      g.speedafLivrees + g.speedafRetournees > 0
                        ? (g.speedafLivrees / (g.speedafLivrees + g.speedafRetournees)) * 100
                        : null
                    )}
                  </td>
                  <td className="py-1.5 text-right font-semibold text-gray-900">{mad(g.ca)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {lignes.length > visibles.length && (
            <button onClick={() => setTout(true)} className="mt-2 w-full py-1.5 text-[12.5px] font-medium text-gray-600 hover:bg-gray-50">
              Voir les {lignes.length} lignes
            </button>
          )}
        </div>
      )}
      <p className="mt-2 text-[11.5px] text-gray-400">
        Pas de profit net par {label.toLowerCase()} : l&apos;Ad Spend n&apos;est pas saisi a ce niveau.
      </p>
    </div>
  );
}
