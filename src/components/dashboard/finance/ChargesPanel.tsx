"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import ConfirmDialog from "../ConfirmDialog";
import Switch from "../Switch";
import { moroccoDate } from "@/lib/morocco-day";
import {
  BASES,
  montantEnVigueur,
  PLATEFORMES,
  type Base,
  type Charge,
  type Depense,
} from "@/lib/finance/profit";
import { envoyer, jourCourt, madExact, periodeTexte, type Listes } from "./format";

/**
 * Le panneau des charges : un montant par charge, avec sa base de
 * calcul et sa date d'effet. Rien n'est prerempli : une charge sans
 * montant s'affiche "A renseigner".
 *
 * Les depenses saisies (Ad Spend, autres) y ont leur historique, avec
 * modification et suppression.
 */

const champ =
  "rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-[13px] text-gray-900 outline-none focus:border-gray-900";
const bouton =
  "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-[12.5px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50";
const boutonPrincipal =
  "flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-gray-800 disabled:opacity-60";

function Base_({ value, onChange }: { value: Base; onChange: (b: Base) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as Base)} className={`${champ} min-w-0`}>
      {BASES.map((b) => (
        <option key={b.id} value={b.id}>
          {b.label}
        </option>
      ))}
    </select>
  );
}

function historiqueMontants(c: Charge): string {
  return c.montants
    .map((m) =>
      `${madExact(m.montant)}${c.base === "fixe" ? "/mois" : ""} ${m.depuis ? `des le ${jourCourt(m.depuis)} ${m.depuis.slice(0, 4)}` : "depuis toujours"}`
    )
    .join(" · ");
}

function LigneCharge({
  charge,
  onListes,
  onErreur,
}: {
  charge: Charge;
  onListes: (l: Listes) => void;
  onErreur: (e: string | null) => void;
}) {
  const aujourdHui = moroccoDate();
  const actuel = montantEnVigueur(charge.montants, aujourdHui);
  const [nom, setNom] = useState(charge.nom);
  const [montant, setMontant] = useState(actuel === null ? "" : String(actuel));
  const [choix, setChoix] = useState(false);
  const [mode, setMode] = useState<"depuis" | "historique">("depuis");
  const [depuis, setDepuis] = useState(aujourdHui);
  const [envoi, setEnvoi] = useState(false);
  const [supprimer, setSupprimer] = useState(false);

  async function appel(url: string, method: string, body?: unknown) {
    setEnvoi(true);
    onErreur(null);
    const r = await envoyer(url, method, body);
    setEnvoi(false);
    if (r.ok) onListes(r.listes);
    else onErreur(r.error);
    return r.ok;
  }

  const valeur = Number(montant.replace(",", "."));
  const valide = montant.trim() !== "" && Number.isFinite(valeur) && valeur >= 0;
  const change = valide && valeur !== actuel;

  async function enregistrerMontant(m: "depuis" | "historique") {
    const ok = await appel(`/api/finance/charges/${charge.id}/montant`, "POST", {
      montant: valeur,
      mode: m,
      depuis: m === "depuis" ? depuis : undefined,
    });
    if (ok) setChoix(false);
  }

  return (
    <div className={`rounded-xl border p-3.5 ${charge.active ? "border-gray-200 bg-white" : "border-gray-200 bg-gray-50 opacity-70"}`}>
      <div className="flex items-center gap-2">
        <input
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          onBlur={() => {
            if (nom.trim() && nom.trim() !== charge.nom) appel(`/api/finance/charges/${charge.id}`, "PATCH", { nom: nom.trim() });
            else setNom(charge.nom);
          }}
          aria-label="Nom de la charge"
          className="min-w-0 flex-1 rounded-md border border-transparent px-1.5 py-1 text-[13.5px] font-semibold text-gray-900 hover:border-gray-200 focus:border-gray-900 focus:outline-none"
        />
        {envoi && <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-400" />}
        <Switch
          checked={charge.active}
          label={charge.active ? "Desactiver la charge" : "Activer la charge"}
          onChange={(v) => appel(`/api/finance/charges/${charge.id}`, "PATCH", { active: v })}
        />
        <button
          onClick={() => setSupprimer(true)}
          aria-label="Supprimer la charge"
          className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
        <Base_ value={charge.base} onChange={(b) => appel(`/api/finance/charges/${charge.id}`, "PATCH", { base: b })} />
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-36 sm:flex-none">
            <input
              inputMode="decimal"
              value={montant}
              onChange={(e) => {
                setMontant(e.target.value);
                setChoix(false);
              }}
              placeholder="A renseigner"
              className={`${champ} w-full pr-11 ${actuel === null ? "border-amber-300 bg-amber-50 placeholder:text-amber-700" : ""}`}
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11.5px] text-gray-400">MAD</span>
          </div>
          <button
            disabled={!change || envoi}
            onClick={() => (charge.montants.length === 0 ? enregistrerMontant("historique") : setChoix(true))}
            className={boutonPrincipal}
          >
            Enregistrer
          </button>
        </div>
      </div>

      {charge.montants.length > 0 ? (
        <p className="mt-1.5 text-[11.5px] text-gray-500">{historiqueMontants(charge)}</p>
      ) : (
        <p className="mt-1.5 text-[11.5px] text-amber-700">Charge non renseignee, profit surestime.</p>
      )}

      {choix && (
        <div className="mt-2.5 space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-[12.5px] text-gray-700">
          <p className="font-medium text-gray-900">Le nouveau montant s&apos;applique :</p>
          <label className="flex flex-wrap items-center gap-2">
            <input type="radio" checked={mode === "depuis"} onChange={() => setMode("depuis")} />
            A partir d&apos;une date
            <input
              type="date"
              value={depuis}
              onChange={(e) => {
                setDepuis(e.target.value);
                setMode("depuis");
              }}
              className={champ}
            />
          </label>
          {mode === "depuis" && <p className="pl-5 text-[11.5px] text-gray-500">L&apos;ancien montant reste pour les jours precedents.</p>}
          <label className="flex items-center gap-2">
            <input type="radio" checked={mode === "historique"} onChange={() => setMode("historique")} />
            Corriger tout l&apos;historique
          </label>
          <div className="flex justify-end gap-2">
            <button onClick={() => setChoix(false)} className={bouton}>
              Annuler
            </button>
            <button disabled={envoi || (mode === "depuis" && !depuis)} onClick={() => enregistrerMontant(mode)} className={boutonPrincipal}>
              Confirmer
            </button>
          </div>
        </div>
      )}

      {supprimer && (
        <ConfirmDialog
          title="Supprimer la charge"
          message={`"${charge.nom}" et tous ses montants seront supprimes, et le profit recalcule sans elle. Pour la garder de cote, desactivez-la plutot.`}
          confirmLabel="Supprimer"
          danger
          pending={envoi}
          onCancel={() => setSupprimer(false)}
          onConfirm={async () => {
            if (await appel(`/api/finance/charges/${charge.id}`, "DELETE")) setSupprimer(false);
          }}
        />
      )}
    </div>
  );
}

function NouvelleCharge({ onListes, onErreur }: { onListes: (l: Listes) => void; onErreur: (e: string | null) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [montant, setMontant] = useState("");
  const [base, setBase] = useState<Base>("livree");
  const [envoi, setEnvoi] = useState(false);

  if (!ouvert) {
    return (
      <button onClick={() => setOuvert(true)} className={`${bouton} flex w-full items-center justify-center gap-1.5 border-dashed py-2.5`}>
        <Plus className="h-3.5 w-3.5" /> Ajouter une charge
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3.5">
      <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom de la charge" className={`${champ} w-full`} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_9rem]">
        <Base_ value={base} onChange={setBase} />
        <input inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="Montant (MAD)" className={champ} />
      </div>
      <div className="flex justify-end gap-2">
        <button onClick={() => setOuvert(false)} className={bouton}>
          Annuler
        </button>
        <button
          disabled={!nom.trim() || envoi}
          className={boutonPrincipal}
          onClick={async () => {
            const valeur = montant.trim() === "" ? null : Number(montant.replace(",", "."));
            if (valeur !== null && (!Number.isFinite(valeur) || valeur < 0)) {
              onErreur("Montant invalide.");
              return;
            }
            setEnvoi(true);
            onErreur(null);
            const r = await envoyer("/api/finance/charges", "POST", { nom: nom.trim(), base, montant: valeur });
            setEnvoi(false);
            if (r.ok) {
              onListes(r.listes);
              setOuvert(false);
              setNom("");
              setMontant("");
            } else onErreur(r.error);
          }}
        >
          {envoi && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Ajouter
        </button>
      </div>
    </div>
  );
}

export function libelleDepense(d: Depense): string {
  if (d.type === "pub") return `Ad Spend · ${PLATEFORMES.find((p) => p.id === d.plateforme)?.label ?? "Autre"}`;
  return d.libelle ?? "Autre";
}

export default function ChargesPanel({
  charges,
  depenses,
  onListes,
  onAjouter,
  onModifier,
  onClose,
}: {
  charges: Charge[];
  depenses: Depense[];
  onListes: (l: Listes) => void;
  onAjouter: (type: "pub" | "autre") => void;
  onModifier: (d: Depense) => void;
  onClose: () => void;
}) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [aSupprimer, setASupprimer] = useState<Depense | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [tout, setTout] = useState(false);
  const visibles = tout ? depenses : depenses.slice(0, 15);

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/30" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col bg-gray-50 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-200 bg-white px-5 py-3.5">
          <h2 className="text-h2 font-semibold text-gray-900">Charges</h2>
          <button onClick={onClose} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="scrollbar-hide flex-1 space-y-3 overflow-y-auto p-4">
          {erreur && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{erreur}</p>}

          {charges.map((c) => (
            // La cle suit les montants : apres un enregistrement, le champ
            // repart du montant en vigueur.
            <LigneCharge key={`${c.id}:${c.base}:${JSON.stringify(c.montants)}:${c.nom}`} charge={c} onListes={onListes} onErreur={setErreur} />
          ))}

          <div className="rounded-xl border border-gray-200 bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[13.5px] font-semibold text-gray-900">Ad Spend</p>
                <p className="text-[11.5px] text-gray-500">Saisi par jour ou par semaine, par plateforme.</p>
              </div>
              <button onClick={() => onAjouter("pub")} className={boutonPrincipal}>
                <Plus className="h-3.5 w-3.5" /> Saisir
              </button>
            </div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[13.5px] font-semibold text-gray-900">Autres</p>
                <p className="text-[11.5px] text-gray-500">Montant libre avec libelle, sur un jour ou une periode.</p>
              </div>
              <button onClick={() => onAjouter("autre")} className={boutonPrincipal}>
                <Plus className="h-3.5 w-3.5" /> Saisir
              </button>
            </div>
          </div>

          <NouvelleCharge onListes={onListes} onErreur={setErreur} />

          <div className="pt-2">
            <h3 className="mb-2 text-h3 font-semibold text-gray-900">Depenses saisies</h3>
            {depenses.length === 0 ? (
              <p className="rounded-xl border border-gray-200 bg-white px-4 py-6 text-center text-[12.5px] text-gray-400">
                Aucune depense saisie.
              </p>
            ) : (
              <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                {visibles.map((d) => (
                  <div key={d.id} className="flex items-center gap-3 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-gray-900">{libelleDepense(d)}</p>
                      <p className="truncate text-[11.5px] text-gray-500">
                        {periodeTexte(d.debut, d.fin)}
                        {d.note ? ` · ${d.note}` : ""}
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-[13px] font-semibold text-gray-900">{madExact(d.montant)}</span>
                    <button onClick={() => onModifier(d)} aria-label="Modifier" className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => setASupprimer(d)} aria-label="Supprimer" className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {depenses.length > visibles.length && (
                  <button onClick={() => setTout(true)} className="w-full py-2 text-[12.5px] font-medium text-gray-600 hover:bg-gray-50">
                    Voir les {depenses.length} depenses
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {aSupprimer && (
        <div onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            title="Supprimer la depense"
            message={`${libelleDepense(aSupprimer)}, ${periodeTexte(aSupprimer.debut, aSupprimer.fin)} : ${madExact(aSupprimer.montant)}. Le profit sera recalcule sans elle.`}
            confirmLabel="Supprimer"
            danger
            pending={envoi}
            onCancel={() => setASupprimer(null)}
            onConfirm={async () => {
              setEnvoi(true);
              const r = await envoyer(`/api/finance/depenses/${aSupprimer.id}`, "DELETE");
              setEnvoi(false);
              if (r.ok) {
                onListes(r.listes);
                setASupprimer(null);
              } else setErreur(r.error);
            }}
          />
        </div>
      )}
    </div>
  );
}
