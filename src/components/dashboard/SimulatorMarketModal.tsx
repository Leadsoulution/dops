"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { lireNombre, type MarchePerso } from "@/lib/simulateur";

const BOUTON = "cursor-pointer rounded-[8.4px] py-2 text-xs transition-colors";

/** Le cadre commun aux deux fenetres du simulateur. */
function Fenetre({
  titre,
  onFermer,
  onValider,
  children,
  bouton,
}: {
  titre: string;
  onFermer: () => void;
  onValider: () => void;
  children: React.ReactNode;
  bouton: React.ReactNode;
}) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [onFermer]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={titre}
        onSubmit={(e) => {
          e.preventDefault();
          onValider();
        }}
        className="flex w-full max-w-md flex-col gap-4 rounded-[11px] border border-(--bord) bg-(--carte) p-6"
      >
        <div className="flex items-center justify-between border-b border-(--bord) pb-2">
          <h3 className="text-base font-bold text-(--titre)">{titre}</h3>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Close"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[5.6px] text-slate-400 hover:bg-(--champ)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
        <div className="flex justify-end gap-2.5 border-t border-(--bord) pt-4">
          <button
            type="button"
            onClick={onFermer}
            className={`${BOUTON} border border-(--bord) px-4 font-semibold text-(--libelle) hover:bg-(--champ)`}
          >
            Cancel
          </button>
          {bouton}
        </div>
      </form>
    </div>
  );
}

/** Ajoute au simulateur un pays qui n'est pas dans la liste. */
export default function SimulatorMarketModal({
  onAjouter,
  onFermer,
}: {
  onAjouter: (p: MarchePerso) => void;
  onFermer: () => void;
}) {
  const [nom, setNom] = useState("");
  const [code, setCode] = useState("");
  const [taux, setTaux] = useState("");

  const brut = code.trim().toUpperCase();
  const devise = brut === "$" ? "USD" : brut;
  const enDollar = devise === "USD";
  const tauxLu = enDollar ? 1 : lireNombre(taux);
  const valide = nom.trim() !== "" && devise !== "" && tauxLu > 0;

  const cadre =
    "flex items-center rounded-[8.4px] border border-(--bord) bg-(--champ) px-3 py-2 focus-within:border-(--bleu)";
  const champ =
    "w-full bg-transparent text-xs font-semibold text-(--texte) outline-none placeholder:font-normal placeholder:text-slate-400 disabled:opacity-50";
  const libelle = "mb-1.5 block text-xs font-semibold text-(--libelle)";

  return (
    <Fenetre
      titre="Custom Market"
      onFermer={onFermer}
      onValider={() => {
        if (valide) onAjouter({ nom: nom.trim(), devise, taux: tauxLu });
      }}
      bouton={
        <button
          type="submit"
          disabled={!valide}
          className={`${BOUTON} bg-(--bleu) px-5 font-bold text-white hover:bg-[#0152d1] disabled:cursor-not-allowed disabled:opacity-40`}
        >
          Add Market
        </button>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className={libelle}>Market name</span>
          <span className={cadre}>
            <input
              autoFocus
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              maxLength={40}
              placeholder="e.g. United Arab Emirates"
              className={champ}
            />
          </span>
        </label>
        <label className="block">
          <span className={libelle}>Currency ($, €, AED, SAR...)</span>
          <span className={cadre}>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={3}
              placeholder="e.g. AED"
              className={champ}
            />
          </span>
        </label>
        <label className="block">
          <span className={libelle}>Exchange rate for 1 USD</span>
          <span className={cadre}>
            <span className="mr-2 min-w-7 text-xs font-bold text-slate-400">
              {enDollar ? "$" : devise || "---"}
            </span>
            <input
              value={enDollar ? "1" : taux}
              onChange={(e) => setTaux(e.target.value.replace(/[^0-9.,]/g, ""))}
              disabled={enDollar}
              inputMode="decimal"
              placeholder="e.g. 3.67"
              className={champ}
            />
          </span>
        </label>
      </div>
    </Fenetre>
  );
}

/** Retirer un marche efface aussi ses frais saisis : on demande avant. */
export function SimulatorDeleteModal({
  nom,
  onSupprimer,
  onFermer,
}: {
  nom: string;
  onSupprimer: () => void;
  onFermer: () => void;
}) {
  return (
    <Fenetre
      titre="Delete custom market?"
      onFermer={onFermer}
      onValider={onSupprimer}
      bouton={
        <button
          type="submit"
          className={`${BOUTON} bg-[#dc2626] px-5 font-bold text-white hover:bg-[#b91c1c]`}
        >
          Delete
        </button>
      }
    >
      <p className="py-1 text-xs leading-relaxed text-(--libelle)">
        {nom} will be deleted, along with all the fees you entered for it.
      </p>
    </Fenetre>
  );
}
