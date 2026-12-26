"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Banknote,
  ChartColumn,
  ChartPie,
  CircleCheck,
  Coins,
  DollarSign,
  Download,
  Layers,
  Loader2,
  MousePointerClick,
  PackageCheck,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  SlidersHorizontal,
  Table2,
  Target,
  TrendingDown,
  TrendingUp,
  Truck,
  Undo2,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import DonutRing from "./DonutRing";
import Sparkline from "./Sparkline";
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

/** La pastille d'evolution, comme sur le Dashboard. */
function Tendance({ valeur, inverse = false }: { valeur: number | null; inverse?: boolean }) {
  if (valeur === null)
    return (
      <span
        title="Pas de periode precedente a comparer"
        className="shrink-0 rounded-full bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-gray-400"
      >
        —
      </span>
    );
  const bon = inverse ? valeur <= 0 : valeur >= 0;
  return (
    <span
      title="Evolution vs periode precedente"
      className={`flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-medium ${
        bon ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"
      }`}
    >
      {valeur >= 0 ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}
      {valeur >= 0 ? "+" : ""}
      {Math.round(valeur)}%
    </span>
  );
}

function Kpi({
  label,
  valeur,
  evo,
  inverse,
  sous,
  icone: Icone,
  spark,
}: {
  label: string;
  valeur: string;
  evo?: number | null;
  inverse?: boolean;
  sous?: string;
  icone: LucideIcon;
  spark?: number[];
}) {
  const bon = evo === null || evo === undefined ? true : inverse ? evo <= 0 : evo >= 0;
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white pt-3.5 transition-shadow hover:shadow-md">
      <div className="px-3.5">
        <div className="mb-2 flex items-start justify-between gap-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <p className="truncate text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">{label}</p>
            {evo !== undefined && <Tendance valeur={evo} inverse={inverse} />}
          </div>
          <Icone className="h-4 w-4 shrink-0 text-gray-300" />
        </div>
        <p className="truncate font-mono text-[18px] font-semibold text-gray-900">{valeur}</p>
        <p className="truncate text-[11px] text-gray-400">{sous ?? "\u00a0"}</p>
      </div>
      {spark && spark.length > 0 ? (
        <Sparkline
          data={spark}
          positive={bon}
          neutral={evo === null || evo === undefined}
          width={160}
          height={30}
          className="mt-1 block h-[38px] w-full"
        />
      ) : (
        <div className="h-3.5" />
      )}
    </div>
  );
}

/** L'en-tete d'une carte : une pastille d'icone, un titre, une ligne d'aide. */
function EnTete({
  icone: Icone,
  ton,
  titre: texte,
  sous,
  action,
}: {
  icone: LucideIcon;
  ton: string;
  titre: string;
  sous?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${ton}`}>
          <Icone className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <h3 className={titre}>{texte}</h3>
          {sous && <p className="text-[11.5px] text-gray-500">{sous}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/** Un taux en anneau ; "—" quand il n'y a rien a mesurer. */
function Anneau({
  label,
  valeur,
  detail: texte,
  couleur,
  evo,
}: {
  label: string;
  valeur: number | null;
  detail: string;
  couleur: string;
  evo: number | null;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-gray-100 bg-gray-50/60 p-3">
      {valeur === null ? (
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-[5px] border-gray-200 font-mono text-[13px] font-semibold text-gray-400">
          —
        </div>
      ) : (
        <DonutRing percent={Math.max(0, Math.min(100, valeur))} color={couleur} />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-semibold text-gray-900">{label}</p>
        <p className="truncate font-mono text-[11.5px] text-gray-500">{texte}</p>
      </div>
      <Tendance valeur={evo} />
    </div>
  );
}

/** Une etape du parcours d'une commande, avec sa part des leads. */
function Etape({
  icone: Icone,
  label,
  valeur,
  base,
  couleur,
  evo,
  inverse,
}: {
  icone: LucideIcon;
  label: string;
  valeur: number;
  base: number;
  couleur: string;
  evo?: number | null;
  inverse?: boolean;
}) {
  const part = base > 0 ? Math.min(100, (valeur / base) * 100) : 0;
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-gray-600">
          <Icone className="h-3.5 w-3.5 shrink-0" style={{ color: couleur }} />
          <span className="truncate">{label}</span>
        </span>
        {evo !== undefined && <Tendance valeur={evo} inverse={inverse} />}
      </div>
      <p className="font-mono text-[20px] font-semibold text-gray-900">{nombre(valeur)}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${part}%`, background: couleur }} />
      </div>
      <p className="mt-1 font-mono text-[10.5px] text-gray-400">{base > 0 ? `${Math.round(part)}% des leads` : "\u00a0"}</p>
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
  const marge = t.ca > 0 ? (calc.profit / t.ca) * 100 : null;
  const partCharges = t.ca > 0 ? Math.min(100, (calc.totalCharges / t.ca) * 100) : calc.totalCharges > 0 ? 100 : 0;
  const spark = (f: (g: JourCalcule) => number) => calc.parJour.map(f);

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

      {/* Profit et indicateurs d'argent */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div
          className={`relative col-span-2 flex flex-col overflow-hidden rounded-xl border pt-4 ${
            profitPositif
              ? "border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-white"
              : "border-red-200 bg-gradient-to-br from-red-50 via-white to-white"
          }`}
        >
          <div className="px-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                    profitPositif ? "bg-emerald-100 text-emerald-600" : "bg-red-100 text-red-600"
                  }`}
                >
                  <Wallet className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500">Profit net</p>
                  <p className="text-[11px] text-gray-400">CA − toutes les charges</p>
                </div>
              </div>
              <Tendance valeur={evolution(calc.profit, prec.profit)} />
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <p
                className={`truncate font-mono text-[30px] font-bold leading-none ${
                  profitPositif ? "text-emerald-600" : "text-red-600"
                }`}
              >
                {mad(calc.profit)}
              </p>
              {marge !== null && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-medium ${
                    profitPositif ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                  }`}
                >
                  marge {Math.round(marge)}%
                </span>
              )}
            </div>
            {/* Ce que devient le CA : la part mangee par les charges, la part qui reste. */}
            <div className="mt-4">
              <div className="flex h-2 overflow-hidden rounded-full bg-gray-100">
                <div className="h-full bg-amber-400 transition-all duration-500" style={{ width: `${partCharges}%` }} />
                <div
                  className={`h-full transition-all duration-500 ${profitPositif ? "bg-emerald-500" : "bg-red-400"}`}
                  style={{ width: `${100 - partCharges}%` }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[11px] text-gray-500">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-blue-500" /> CA <b className="font-mono text-gray-800">{mad(t.ca)}</b>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-400" /> Charges{" "}
                  <b className="font-mono text-gray-800">{mad(calc.totalCharges)}</b>
                </span>
              </div>
            </div>
          </div>
          <Sparkline
            data={spark((g) => g.profit)}
            positive={profitPositif}
            width={320}
            height={30}
            className="mt-2 block h-[44px] w-full"
          />
        </div>
        <Kpi
          icone={Banknote}
          label="Chiffre d'affaires"
          valeur={mad(t.ca)}
          evo={evolution(t.ca, prec.totaux.ca)}
          sous={`${nombre(t.livrees)} livrees`}
          spark={spark((g) => g.ca)}
        />
        <Kpi
          icone={Receipt}
          label="Total charges"
          valeur={mad(calc.totalCharges)}
          evo={evolution(calc.totalCharges, prec.totalCharges)}
          inverse
          sous={`dont Ad Spend ${mad(calc.adSpend)}`}
          spark={spark((g) => g.totalCharges)}
        />
        <Kpi
          icone={Coins}
          label="Profit par livree"
          valeur={mad(calc.profitParLivree)}
          evo={evolution(calc.profitParLivree, prec.profitParLivree)}
          spark={spark((g) => (g.livrees > 0 ? g.profit / g.livrees : 0))}
        />
        <Kpi
          icone={Target}
          label="ROAS"
          valeur={fois(calc.roas)}
          evo={evolution(calc.roas, prec.roas)}
          sous="CA / Ad Spend"
          spark={spark((g) => (g.adSpend > 0 ? g.ca / g.adSpend : 0))}
        />
        <Kpi
          icone={Percent}
          label="ROI"
          valeur={pct(calc.roi)}
          evo={evolution(calc.roi, prec.roi)}
          sous="profit / total charges"
          spark={spark((g) => (g.totalCharges > 0 ? (g.profit / g.totalCharges) * 100 : 0))}
        />
        <Kpi
          icone={MousePointerClick}
          label="CPL"
          valeur={mad(calc.cpl)}
          evo={evolution(calc.cpl, prec.cpl)}
          inverse
          sous={`pub / livree ${mad(calc.pubParLivree)}`}
          spark={spark((g) => (g.leads > 0 ? g.adSpend / g.leads : 0))}
        />
      </div>

      {/* Volumes et taux */}
      <div className="grid gap-4 xl:grid-cols-3">
        <div className={`${carte} xl:col-span-2`}>
          <EnTete
            icone={Activity}
            ton="bg-blue-50 text-blue-600"
            titre="Parcours des commandes"
            sous="Du lead a la livraison, sur la periode"
          />
          <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
            <Etape
              icone={Users}
              label="Leads"
              valeur={t.leads}
              base={t.leads}
              couleur="#3b82f6"
              evo={evolution(t.leads, prec.totaux.leads)}
            />
            <Etape
              icone={CircleCheck}
              label="Confirmees"
              valeur={t.confirmees}
              base={t.leads}
              couleur="#8b5cf6"
              evo={evolution(t.confirmees, prec.totaux.confirmees)}
            />
            <Etape
              icone={PackageCheck}
              label="Livrees"
              valeur={t.livrees}
              base={t.leads}
              couleur="#10b981"
              evo={evolution(t.livrees, prec.totaux.livrees)}
            />
            <Etape
              icone={Undo2}
              label="Retours"
              valeur={t.retournees}
              base={t.leads}
              couleur="#ef4444"
              evo={evolution(t.retournees, prec.totaux.retournees)}
              inverse
            />
            <Etape icone={Truck} label="En cours" valeur={t.enCours} base={t.leads} couleur="#0ea5e9" />
          </div>
        </div>
        <div className={carte}>
          <EnTete icone={ChartPie} ton="bg-violet-50 text-violet-600" titre="Taux" sous="Memes regles que la partie Confirmation" />
          <div className="space-y-2.5">
            <Anneau
              label="Taux de confirmation"
              valeur={calc.tauxConfirmation}
              detail={`${nombre(t.confirmees)} / ${nombre(t.leads)} leads`}
              couleur="#8b5cf6"
              evo={evolution(calc.tauxConfirmation, prec.tauxConfirmation)}
            />
            <Anneau
              label="Taux de livraison final Speedaf"
              valeur={calc.tauxLivraison}
              detail={`${nombre(t.speedafLivrees)} / ${nombre(t.speedafLivrees + t.speedafRetournees)} abouties`}
              couleur="#0ea5e9"
              evo={evolution(calc.tauxLivraison, prec.tauxLivraison)}
            />
          </div>
        </div>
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
        <EnTete icone={TrendingUp} ton="bg-emerald-50 text-emerald-600" titre="CA, charges et profit net" sous="Survolez la courbe pour voir le detail" />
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
          <EnTete
            icone={Layers}
            ton="bg-amber-50 text-amber-600"
            titre="Charges par categorie"
            sous="Ou part l'argent"
            action={
              <button onClick={ouvrirCharges} className={boutonSecondaire}>
                <SlidersHorizontal className="h-3.5 w-3.5" /> Modifier
              </button>
            }
          />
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
                  <tr key={r.nom} className="border-b border-gray-50 transition-colors last:border-0 hover:bg-gray-50/70">
                    <td className="whitespace-nowrap py-2 pr-3 font-medium text-gray-900">
                      <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: r.couleur }} />
                      {r.nom}
                    </td>
                    <td className={`py-2 pr-3 ${r.aRenseigner ? "text-amber-700" : "text-gray-500"}`}>{r.calcul}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right font-semibold text-gray-900">{mad(r.total)}</td>
                    <td className="whitespace-nowrap py-2 text-right text-gray-500">
                      <div className="flex items-center justify-end gap-2">
                        <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-gray-100 sm:block">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${calc.totalCharges > 0 ? (r.total / calc.totalCharges) * 100 : 0}%`,
                              background: r.couleur,
                            }}
                          />
                        </div>
                        <span className="w-9 font-mono">
                          {calc.totalCharges > 0 ? pct((r.total / calc.totalCharges) * 100) : "—"}
                        </span>
                      </div>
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
          <EnTete icone={ChartColumn} ton="bg-orange-50 text-orange-600" titre="Charges dans le temps" />
          <StackedBars
            labels={labels}
            format={mad}
            series={categories.map((c) => ({ name: c.nom, color: c.couleur, data: groupes.map(c.valeur) }))}
          />
        </div>
      </div>

      <div className={carte}>
        <EnTete icone={ChartPie} ton="bg-sky-50 text-sky-600" titre="Taux de confirmation et de livraison finale Speedaf" />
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
      <EnTete
        icone={Table2}
        ton="bg-gray-100 text-gray-600"
        titre={`Detail par ${nom}`}
        action={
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
        }
      />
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
              <tr key={g.jour} className="border-b border-gray-50 transition-colors hover:bg-gray-50/70">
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
  const caMax = Math.max(1, ...lignes.map((g) => g.ca));

  return (
    <div className={carte}>
      <EnTete
        icone={ChartColumn}
        ton="bg-indigo-50 text-indigo-600"
        titre="Statistiques"
        sous={`Par ${label.toLowerCase()}`}
        action={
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
        }
      />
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
                <tr key={g.nom} className="border-b border-gray-50 transition-colors last:border-0 hover:bg-gray-50/70">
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
                  <td className="py-1.5 text-right font-semibold text-gray-900">
                    <div className="flex items-center justify-end gap-2">
                      <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-gray-100 sm:block">
                        <div className="h-full rounded-full bg-blue-500" style={{ width: `${(g.ca / caMax) * 100}%` }} />
                      </div>
                      <span className="font-mono">{mad(g.ca)}</span>
                    </div>
                  </td>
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
