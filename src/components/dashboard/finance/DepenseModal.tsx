"use client";

import { useEffect, useState } from "react";
import ProjetLogo from "../ProjetLogo";
import type { Projet } from "@/lib/projets";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { moroccoDate } from "@/lib/morocco-day";
import { PLATEFORMES, semaineDe, type Depense, type Plateforme } from "@/lib/finance/profit";
import { envoyer, jourCourt, madExact, periodeTexte, type Listes } from "./format";

/**
 * Saisie d'une depense : de l'Ad Spend (un jour ou une semaine, sur une
 * plateforme) ou un autre frais (un libelle, un jour ou une periode).
 *
 * Un jour deja saisi pour la meme plateforme n'est jamais compte deux
 * fois : le serveur refuse, la fenetre montre les saisies en cause et
 * propose de les remplacer.
 */
export default function DepenseModal({
  initiale,
  typeInitial = "pub",
  onClose,
  onSaved,
}: {
  initiale?: Depense;
  typeInitial?: "pub" | "autre";
  onClose: () => void;
  onSaved: (listes: Listes) => void;
}) {
  const aujourdHui = moroccoDate();
  const [type, setType] = useState<"pub" | "autre">(initiale?.type ?? typeInitial);
  const [duree, setDuree] = useState<"jour" | "semaine">(
    initiale && initiale.type === "pub" && initiale.debut !== initiale.fin ? "semaine" : "jour"
  );
  const [jour, setJour] = useState(initiale?.debut ?? aujourdHui);
  const [fin, setFin] = useState(initiale?.fin ?? "");
  const [plateforme, setPlateforme] = useState<Plateforme>(initiale?.plateforme ?? "meta");
  const [libelle, setLibelle] = useState(initiale?.libelle ?? "");
  const [montant, setMontant] = useState(initiale ? String(initiale.montant) : "");
  const [note, setNote] = useState(initiale?.note ?? "");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  /*
   * Le projet de la depense. Un projet ouvert dans l'application la
   * prend ; avec "Tous les projets", on le choisit ici. La pub d'une
   * boutique ne doit pas peser sur le profit d'une autre.
   */
  const [projets, setProjets] = useState<Projet[]>([]);
  const [projetOuvert, setProjetOuvert] = useState<string | null>(null);
  const [projetId, setProjetId] = useState<string | null>(initiale?.projetId ?? null);

  useEffect(() => {
    let annule = false;
    fetch("/api/projets/choix")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (annule || !data) return;
        const liste: Projet[] = data.projets ?? [];
        setProjets(liste);
        setProjetOuvert(data.choix ?? null);
        setProjetId((v) => v ?? data.choix ?? liste[0]?.id ?? null);
      })
      .catch(() => {
        /* Le serveur pose le projet ouvert. */
      });
    return () => {
      annule = true;
    };
  }, []);
  // Les saisies en cause, valables pour la plateforme et les jours
  // auxquels elles ont ete trouvees : changer l'un ou l'autre les oublie.
  const [trouves, setTrouves] = useState<{ cle: string; liste: Depense[] } | null>(null);

  const semaine = semaineDe(jour || aujourdHui);
  const bornes =
    type === "pub"
      ? duree === "semaine"
        ? semaine
        : { debut: jour, fin: jour }
      : { debut: jour, fin: fin && fin >= jour ? fin : jour };
  const cle = `${type}|${plateforme}|${bornes.debut}|${bornes.fin}|${projetId ?? ""}`;
  const conflits = trouves?.cle === cle ? trouves.liste : null;

  async function enregistrer(remplacer: boolean) {
    setErreur(null);
    const valeur = Number(montant.replace(",", "."));
    if (!montant.trim() || !Number.isFinite(valeur) || valeur < 0) {
      setErreur("Indiquez un montant en MAD.");
      return;
    }
    if (!jour) {
      setErreur("Choisissez une date.");
      return;
    }
    if (type === "autre" && !libelle.trim()) {
      setErreur("Indiquez un libelle.");
      return;
    }
    setEnvoi(true);
    const r = await envoyer(
      initiale ? `/api/finance/depenses/${initiale.id}` : "/api/finance/depenses",
      initiale ? "PATCH" : "POST",
      {
        type,
        plateforme: type === "pub" ? plateforme : null,
        libelle: type === "autre" ? libelle.trim() : null,
        montant: valeur,
        debut: bornes.debut,
        fin: bornes.fin,
        note: note.trim() || null,
        projetId,
        remplacer,
      }
    );
    setEnvoi(false);
    if (r.ok) {
      onSaved(r.listes);
      onClose();
    } else if (r.status === 409 && Array.isArray(r.details)) {
      setTrouves({ cle, liste: r.details as Depense[] });
    } else {
      setErreur(r.error);
    }
  }

  const champ =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 outline-none focus:border-gray-900";
  const libelleChamp = "mb-1 block text-[12px] font-medium text-gray-600";
  const onglet = (actif: boolean) =>
    `flex-1 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
      actif ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
    }`;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 sm:items-center sm:px-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-xl">
        <div className="flex items-start justify-between px-5 pb-2 pt-4">
          <h2 className="text-h2 font-semibold text-gray-900">
            {initiale ? "Modifier la depense" : "Ajouter une depense"}
          </h2>
          <button onClick={onClose} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 px-5 pb-5 pt-1">
          {projets.length > 1 && (projetOuvert === null || initiale) && (
            <div>
              <span className={libelleChamp}>Projet</span>
              <div className="flex flex-wrap gap-1.5">
                {projets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProjetId(p.id)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[12.5px] font-medium ${
                      projetId === p.id
                        ? "border-gray-900 bg-gray-900 text-white"
                        : "border-gray-200 text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <ProjetLogo nom={p.nom} couleur={p.couleur} logo={p.logo} taille={18} className="rounded-md" />
                    {p.nom}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!initiale && (
            <div className="flex rounded-lg bg-gray-100 p-1">
              <button className={onglet(type === "pub")} onClick={() => setType("pub")}>
                Ad Spend
              </button>
              <button className={onglet(type === "autre")} onClick={() => setType("autre")}>
                Autre depense
              </button>
            </div>
          )}

          {type === "pub" ? (
            <>
              <div>
                <span className={libelleChamp}>Periode</span>
                <div className="flex rounded-lg bg-gray-100 p-1">
                  <button className={onglet(duree === "jour")} onClick={() => setDuree("jour")}>
                    Jour
                  </button>
                  <button className={onglet(duree === "semaine")} onClick={() => setDuree("semaine")}>
                    Semaine (lundi-dimanche)
                  </button>
                </div>
              </div>
              <label className="block">
                <span className={libelleChamp}>{duree === "semaine" ? "Un jour de la semaine" : "Date"}</span>
                <input type="date" value={jour} onChange={(e) => setJour(e.target.value)} className={champ} />
                {duree === "semaine" && jour && (
                  <span className="mt-1 block text-[12px] text-gray-500">
                    Du lundi {jourCourt(semaine.debut)} au dimanche {jourCourt(semaine.fin)}, reparti sur les 7 jours.
                  </span>
                )}
              </label>
              <label className="block">
                <span className={libelleChamp}>Plateforme</span>
                <select value={plateforme} onChange={(e) => setPlateforme(e.target.value as Plateforme)} className={champ}>
                  {PLATEFORMES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <>
              <label className="block">
                <span className={libelleChamp}>Libelle</span>
                <input value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="Ex. Loyer, abonnement..." className={champ} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className={libelleChamp}>Date ou debut</span>
                  <input type="date" value={jour} onChange={(e) => setJour(e.target.value)} className={champ} />
                </label>
                <label className="block">
                  <span className={libelleChamp}>Fin (facultative)</span>
                  <input type="date" value={fin} min={jour} onChange={(e) => setFin(e.target.value)} className={champ} />
                </label>
              </div>
              {bornes.debut !== bornes.fin && (
                <span className="block text-[12px] text-gray-500">
                  Reparti par jour sur {periodeTexte(bornes.debut, bornes.fin)}.
                </span>
              )}
            </>
          )}

          <label className="block">
            <span className={libelleChamp}>Montant (MAD)</span>
            <input
              inputMode="decimal"
              value={montant}
              onChange={(e) => setMontant(e.target.value)}
              placeholder="0"
              className={champ}
            />
          </label>
          <label className="block">
            <span className={libelleChamp}>Note (facultative)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} className={champ} />
          </label>

          {conflits && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-800">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-medium">Ces jours sont deja saisis pour cette plateforme :</p>
                  <ul className="mt-1 space-y-0.5">
                    {conflits.map((c) => (
                      <li key={c.id}>
                        {periodeTexte(c.debut, c.fin)} — {madExact(c.montant)}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1">Remplacer supprime ces saisies et garde la nouvelle. Rien n&apos;est compte deux fois.</p>
                </div>
              </div>
            </div>
          )}

          {erreur && <p className="text-[12.5px] text-red-600">{erreur}</p>}

          <div className="flex justify-end gap-2.5 pt-1">
            <button
              onClick={onClose}
              disabled={envoi}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              onClick={() => enregistrer(conflits !== null)}
              disabled={envoi}
              className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-medium text-white disabled:opacity-60 ${
                conflits ? "bg-amber-600 hover:bg-amber-700" : "bg-gray-900 hover:bg-gray-800"
              }`}
            >
              {envoi && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {conflits ? "Remplacer" : "Enregistrer"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
