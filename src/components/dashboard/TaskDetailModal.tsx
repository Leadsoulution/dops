"use client";

import { useEffect, useState } from "react";
import {
  Calendar,
  CircleDot,
  Flag,
  ListChecks,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import ConfirmDialog from "./ConfirmDialog";
import {
  Avatar,
  MenuAssignes,
  MenuEcheance,
  MenuPriorite,
  MenuStatut,
  PastilleStatut,
  RondStatut,
} from "./taches-ui";
import {
  enRetard,
  estAdmin,
  peutSupprimer,
  trierTaches,
  type CommentaireTache,
  type Personne,
  type StatutTache,
  type Tache,
} from "@/lib/taches";
import { moroccoDate } from "@/lib/morocco-day";

/** "8 dec. 2026, 17:07", a l'heure du Maroc. */
function quand(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Casablanca",
  }).format(d);
}

/**
 * La fiche d'une tache, comme la vue tache de ClickUp : a gauche le
 * nom, les champs, la description et les sous-taches ; a droite
 * l'activite, ou l'on commente.
 */
export default function TaskDetailModal({
  tache,
  taches,
  personnes,
  moi,
  onModifier,
  onCreer,
  onSupprimer,
  onOuvrir,
  onFermer,
}: {
  tache: Tache;
  taches: Tache[];
  personnes: Map<string, Personne>;
  moi: { id: string; role: string };
  onModifier: (id: string, changes: Partial<Tache>) => Promise<void>;
  onCreer: (t: Partial<Tache>) => Promise<Tache | null>;
  onSupprimer: (id: string) => Promise<void>;
  onOuvrir: (id: string) => void;
  onFermer: () => void;
}) {
  const admin = estAdmin(moi);
  const aujourdhui = moroccoDate();
  const parent = tache.parentId ? taches.find((t) => t.id === tache.parentId) : null;
  const sousTaches = trierTaches(taches.filter((t) => t.parentId === tache.id));
  const faites = sousTaches.filter((t) => t.status === "termine").length;

  // Le titre et la description s'ecrivent librement et partent a la
  // sortie du champ, comme dans ClickUp : pas de bouton Enregistrer.
  const [titre, setTitre] = useState({ id: tache.id, base: tache.title, v: tache.title });
  if (titre.id !== tache.id || titre.base !== tache.title) {
    setTitre({ id: tache.id, base: tache.title, v: tache.title });
  }
  const descBase = tache.description ?? "";
  const [desc, setDesc] = useState({ id: tache.id, base: descBase, v: descBase });
  if (desc.id !== tache.id || desc.base !== descBase) {
    setDesc({ id: tache.id, base: descBase, v: descBase });
  }

  const [nouvelleSousTache, setNouvelleSousTache] = useState("");
  const [ajoutEnCours, setAjoutEnCours] = useState(false);
  const [aSupprimer, setASupprimer] = useState(false);
  const [suppression, setSuppression] = useState(false);

  // Les commentaires sont ranges avec l'id de leur tache : passer a une
  // sous-tache montre un chargement, et non ceux de la tache d'avant.
  const [lus, setLus] = useState<{ id: string; liste: CommentaireTache[] } | null>(null);
  const commentaires = lus?.id === tache.id ? lus.liste : null;
  const setCommentaires = (f: (c: CommentaireTache[] | null) => CommentaireTache[]) =>
    setLus((l) => ({ id: tache.id, liste: f(l?.id === tache.id ? l.liste : null) }));
  const [commentaire, setCommentaire] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    const id = tache.id;
    fetch(`/api/tasks/${id}/comments`)
      .then((r) => r.json())
      .then((b) => {
        if (!annule) setLus({ id, liste: b.comments ?? [] });
      })
      .catch(() => {
        if (!annule) setLus({ id, liste: [] });
      });
    return () => {
      annule = true;
    };
  }, [tache.id]);

  useEffect(() => {
    function touche(e: KeyboardEvent) {
      if (e.key === "Escape" && !aSupprimer) onFermer();
    }
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [onFermer, aSupprimer]);

  async function enregistrerTitre() {
    const v = titre.v.trim();
    if (!v) {
      setTitre({ ...titre, v: titre.base });
      return;
    }
    if (v !== tache.title) await onModifier(tache.id, { title: v });
  }

  async function enregistrerDescription() {
    if (desc.v.trim() !== descBase.trim()) {
      await onModifier(tache.id, { description: desc.v.trim() || null });
    }
  }

  async function ajouterSousTache() {
    const v = nouvelleSousTache.trim();
    if (!v) return;
    setAjoutEnCours(true);
    try {
      const creee = await onCreer({
        title: v,
        parentId: tache.id,
        assigneeIds: tache.assigneeIds,
      });
      if (creee) setNouvelleSousTache("");
    } finally {
      setAjoutEnCours(false);
    }
  }

  async function envoyerCommentaire() {
    const v = commentaire.trim();
    if (!v) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const res = await fetch(`/api/tasks/${tache.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: v }),
      });
      const b = await res.json();
      if (!res.ok) throw new Error(b.error ?? "Commentaire refuse.");
      setCommentaires((c) => [...(c ?? []), b.comment]);
      setCommentaire("");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur inattendue.");
    } finally {
      setEnvoi(false);
    }
  }

  const changerStatut = (s: StatutTache) => onModifier(tache.id, { status: s });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 sm:px-4 sm:py-8"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <div className="flex min-h-full w-full flex-col bg-white shadow-2xl sm:min-h-0 sm:max-w-5xl sm:rounded-xl">
        {/* En-tete : fil d'Ariane et actions */}
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
          <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-gray-500">
            <ListChecks className="h-4 w-4 shrink-0 text-gray-400" />
            <span>Taches</span>
            {parent && (
              <>
                <span className="text-gray-300">/</span>
                <button
                  onClick={() => onOuvrir(parent.id)}
                  className="truncate hover:text-blue-600 hover:underline"
                >
                  {parent.title}
                </button>
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            {peutSupprimer(moi, tache) && (
              <button
                onClick={() => setASupprimer(true)}
                title="Supprimer la tache"
                className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              onClick={onFermer}
              className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col lg:flex-row">
          {/* Colonne principale */}
          <div className="min-w-0 flex-1 px-5 py-4 lg:px-7 lg:py-5">
            <div className="mb-3 flex items-center gap-2">
              <MenuStatut
                statut={tache.status}
                onChange={changerStatut}
                bouton={<PastilleStatut statut={tache.status} />}
              />
              {tache.status !== "termine" ? (
                <button
                  onClick={() => changerStatut("termine")}
                  className="flex items-center gap-1 rounded border border-gray-200 px-2 py-0.5 text-[11.5px] font-medium text-gray-500 hover:border-emerald-500 hover:text-emerald-600"
                >
                  <RondStatut statut="termine" taille={12} />
                  Marquer terminee
                </button>
              ) : (
                <button
                  onClick={() => changerStatut("a_faire")}
                  className="rounded border border-gray-200 px-2 py-0.5 text-[11.5px] font-medium text-gray-500 hover:bg-gray-50"
                >
                  Rouvrir
                </button>
              )}
            </div>

            <textarea
              value={titre.v}
              onChange={(e) => setTitre({ ...titre, v: e.target.value.replace(/\n/g, "") })}
              onBlur={enregistrerTitre}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  (e.target as HTMLTextAreaElement).blur();
                }
              }}
              rows={1}
              maxLength={500}
              className="field-sizing-content w-full resize-none rounded-md border border-transparent px-1 py-0.5 text-[22px] font-semibold leading-snug text-gray-900 hover:border-gray-200 focus:border-blue-400 focus:outline-none"
            />

            {/* Champs */}
            <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2.5 sm:grid-cols-2">
              <Champ icone={CircleDot} libelle="Statut">
                <MenuStatut
                  statut={tache.status}
                  onChange={changerStatut}
                  bouton={<PastilleStatut statut={tache.status} />}
                />
              </Champ>
              <Champ icone={Users} libelle="Assignes">
                <MenuAssignes
                  ids={tache.assigneeIds}
                  personnes={personnes}
                  modifiable={admin}
                  avecNoms
                  onChange={(ids) => onModifier(tache.id, { assigneeIds: ids })}
                />
              </Champ>
              <Champ icone={Calendar} libelle="Echeance">
                <MenuEcheance
                  jour={tache.dueDate}
                  enRetard={enRetard(tache, aujourdhui)}
                  avecIcone={false}
                  onChange={(j) => onModifier(tache.id, { dueDate: j })}
                />
              </Champ>
              <Champ icone={Flag} libelle="Priorite">
                <MenuPriorite
                  priorite={tache.priority}
                  avecLibelle
                  onChange={(p) => onModifier(tache.id, { priority: p })}
                />
              </Champ>
            </div>

            {/* Description */}
            <div className="mt-5">
              <p className="mb-1.5 text-[12px] font-medium text-gray-500">Description</p>
              <textarea
                value={desc.v}
                onChange={(e) => setDesc({ ...desc, v: e.target.value })}
                onBlur={enregistrerDescription}
                rows={4}
                placeholder="Ajouter une description..."
                className="w-full resize-y rounded-lg border border-gray-200 px-3 py-2 text-[13px] leading-relaxed text-gray-700 placeholder:text-gray-400 focus:border-blue-400 focus:outline-none"
              />
            </div>

            {/* Sous-taches */}
            {!tache.parentId && (
              <div className="mt-5">
                <div className="mb-2 flex items-center gap-2">
                  <p className="text-[13px] font-semibold text-gray-800">Sous-taches</p>
                  {sousTaches.length > 0 && (
                    <>
                      <span className="text-[12px] text-gray-400">
                        {faites}/{sousTaches.length}
                      </span>
                      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-gray-100">
                        <span
                          className="block h-full rounded-full bg-emerald-500"
                          style={{ width: `${(faites / sousTaches.length) * 100}%` }}
                        />
                      </span>
                    </>
                  )}
                </div>
                <div className="overflow-hidden rounded-lg border border-gray-200">
                  {sousTaches.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center gap-2.5 border-b border-gray-100 px-3 py-2 last:border-b-0 hover:bg-gray-50"
                    >
                      <MenuStatut
                        statut={s.status}
                        onChange={(st) => onModifier(s.id, { status: st })}
                      />
                      <button
                        onClick={() => onOuvrir(s.id)}
                        className={`min-w-0 flex-1 truncate text-left text-[13px] ${
                          s.status === "termine" ? "text-gray-400 line-through" : "text-gray-800"
                        }`}
                      >
                        {s.title}
                      </button>
                      <MenuAssignes
                        ids={s.assigneeIds}
                        personnes={personnes}
                        modifiable={admin}
                        onChange={(ids) => onModifier(s.id, { assigneeIds: ids })}
                      />
                      <MenuEcheance
                        jour={s.dueDate}
                        enRetard={enRetard(s, aujourdhui)}
                        onChange={(j) => onModifier(s.id, { dueDate: j })}
                      />
                      <MenuPriorite
                        priorite={s.priority}
                        onChange={(p) => onModifier(s.id, { priority: p })}
                      />
                    </div>
                  ))}
                  <div className="flex items-center gap-2 px-3 py-2">
                    {ajoutEnCours ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-400" />
                    ) : (
                      <Plus className="h-3.5 w-3.5 text-gray-400" />
                    )}
                    <input
                      value={nouvelleSousTache}
                      onChange={(e) => setNouvelleSousTache(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") ajouterSousTache();
                      }}
                      disabled={ajoutEnCours}
                      placeholder="Ajouter une sous-tache (Entree pour valider)"
                      className="min-w-0 flex-1 bg-transparent text-[13px] text-gray-700 placeholder:text-gray-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <p className="mt-5 text-[11.5px] text-gray-400">
              Creee par {tache.createdByName ?? "inconnu"} le {quand(tache.createdAt)}
              {tache.completedAt && ` · terminee le ${quand(tache.completedAt)}`}
            </p>
          </div>

          {/* Activite */}
          <div className="flex w-full flex-col border-t border-gray-100 bg-gray-50/60 lg:w-[340px] lg:border-l lg:border-t-0">
            <p className="flex items-center gap-1.5 border-b border-gray-100 px-4 py-3 text-[13px] font-semibold text-gray-800">
              <MessageSquare className="h-4 w-4 text-gray-400" />
              Activite
            </p>
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 lg:max-h-[55vh]">
              <p className="text-[11.5px] text-gray-400">
                {tache.createdByName ?? "Quelqu'un"} a cree cette tache · {quand(tache.createdAt)}
              </p>
              {commentaires === null ? (
                <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
              ) : (
                commentaires.map((c) => (
                  <div key={c.id} className="flex gap-2">
                    <Avatar
                      personne={
                        (c.authorId && personnes.get(c.authorId)) || {
                          id: c.authorId ?? "",
                          name: c.authorName ?? "?",
                          avatarColor: "bg-gray-500",
                          actif: false,
                        }
                      }
                      taille={26}
                    />
                    <div className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2">
                      <p className="text-[12px]">
                        <span className="font-semibold text-gray-800">{c.authorName ?? "?"}</span>
                        <span className="ml-1.5 text-gray-400">{quand(c.createdAt)}</span>
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] text-gray-700">
                        {c.body}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="border-t border-gray-100 p-3">
              {erreur && <p className="mb-1.5 text-[12px] text-red-600">{erreur}</p>}
              <div className="flex items-end gap-2 rounded-lg border border-gray-300 bg-white px-2.5 py-2 focus-within:border-blue-500">
                <textarea
                  value={commentaire}
                  onChange={(e) => setCommentaire(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      envoyerCommentaire();
                    }
                  }}
                  rows={2}
                  maxLength={5000}
                  placeholder="Ecrire un commentaire..."
                  className="min-w-0 flex-1 resize-none bg-transparent text-[13px] text-gray-700 placeholder:text-gray-400 focus:outline-none"
                />
                <button
                  onClick={envoyerCommentaire}
                  disabled={envoi || !commentaire.trim()}
                  className="rounded-md bg-blue-600 p-1.5 text-white hover:bg-blue-700 disabled:opacity-40"
                >
                  {envoi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {aSupprimer && (
        <ConfirmDialog
          title="Supprimer cette tache ?"
          message={
            sousTaches.length > 0
              ? `"${tache.title}" et ses ${sousTaches.length} sous-taches seront supprimees, avec leurs commentaires. Cela ne se defait pas.`
              : `"${tache.title}" sera supprimee, avec ses commentaires. Cela ne se defait pas.`
          }
          confirmLabel="Supprimer"
          danger
          pending={suppression}
          onCancel={() => setASupprimer(false)}
          onConfirm={async () => {
            setSuppression(true);
            try {
              await onSupprimer(tache.id);
            } finally {
              setSuppression(false);
              setASupprimer(false);
            }
          }}
        />
      )}
    </div>
  );
}

function Champ({
  icone: Icone,
  libelle,
  children,
}: {
  icone: React.ComponentType<{ className?: string }>;
  libelle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[30px] items-center gap-3">
      <span className="flex w-24 shrink-0 items-center gap-1.5 text-[12.5px] text-gray-500">
        <Icone className="h-3.5 w-3.5" />
        {libelle}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
