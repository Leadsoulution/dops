"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { lireNombre, type MarchePerso } from "@/lib/simulateur";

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

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [onFermer]);

  const brut = code.trim().toUpperCase();
  const devise = brut === "$" ? "USD" : brut;
  const tauxLu = devise === "USD" ? 1 : lireNombre(taux);
  const valide = nom.trim() !== "" && devise !== "" && tauxLu > 0;
  const champ =
    "w-full rounded-lg border border-gray-300 px-3 py-2 text-[13px] text-gray-700 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none disabled:bg-gray-50";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="titre-marche"
        onSubmit={(e) => {
          e.preventDefault();
          if (valide) onAjouter({ nom: nom.trim(), devise, taux: tauxLu });
        }}
        className="w-full max-w-sm rounded-xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h2 id="titre-marche" className="text-h2 font-semibold text-gray-900">
            Autre marche
          </h2>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer"
            className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3 px-5 py-4">
          <label className="block">
            <span className="mb-1 block text-[12.5px] text-gray-600">Nom du marche</span>
            <input
              autoFocus
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              maxLength={40}
              placeholder="Emirats arabes unis"
              className={champ}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12.5px] text-gray-600">Devise</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={3}
              placeholder="AED"
              className={champ}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12.5px] text-gray-600">
              Combien de {devise || "cette devise"} pour 1 USD ?
            </span>
            <input
              value={devise === "USD" ? "1" : taux}
              onChange={(e) => setTaux(e.target.value.replace(/[^0-9.,]/g, ""))}
              disabled={devise === "USD"}
              inputMode="decimal"
              placeholder="3,67"
              className={champ}
            />
          </label>
          <p className="text-[12px] text-gray-500">
            Les frais de ce marche partent de zero. Vous les saisirez ensuite.
          </p>
        </div>
        <div className="flex justify-end gap-2.5 px-5 pb-4">
          <button
            type="button"
            onClick={onFermer}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={!valide}
            className="rounded-lg bg-gray-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            Ajouter
          </button>
        </div>
      </form>
    </div>
  );
}
