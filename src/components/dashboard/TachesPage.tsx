"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Columns3,
  GitBranch,
  List,
  ListChecks,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  User,
} from "lucide-react";
import SelectDropdown from "./SelectDropdown";
import TaskDetailModal from "./TaskDetailModal";
import {
  MenuAssignes,
  MenuEcheance,
  MenuPriorite,
  MenuStatut,
  PastilleStatut,
  DrapeauPriorite,
  libelleEcheance,
  statutDe,
} from "./taches-ui";
import {
  STATUTS,
  enRetard,
  estAdmin,
  positionEntre,
  trierTaches,
  type Personne,
  type StatutTache,
  type Tache,
} from "@/lib/taches";
import { moroccoDate } from "@/lib/morocco-day";

type Vue = "liste" | "tableau";
const TOUS = "Tout le monde";

/**
 * Les taches de l'equipe, sur le modele de ClickUp.
 *
 * Deux vues sur les memes taches : la Liste, groupee par statut, et le
 * Tableau, une colonne par statut ou l'on fait glisser les cartes.
 * Statut, assignes, echeance et priorite se changent d'un clic, sans
 * ouvrir la tache ; un clic sur le nom ouvre la fiche complete.
 *
 * Un agent ne recoit du serveur que ses propres taches : il n'y a rien
 * a masquer ici. Un administrateur les recoit toutes, et peut filtrer
 * par personne.
 */
export default function TachesPage() {
  const [taches, setTaches] = useState<Tache[]>([]);
  const [personnes, setPersonnes] = useState<Personne[]>([]);
  const [moi, setMoi] = useState<{ id: string; role: string } | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const [vue, setVue] = useState<Vue>("liste");
  const [recherche, setRecherche] = useState("");
  const [filtrePersonne, setFiltrePersonne] = useState(TOUS);
  const [moiSeulement, setMoiSeulement] = useState(false);
  const [ouverte, setOuverte] = useState<string | null>(null);

  function choisirVue(v: Vue) {
    setVue(v);
    localStorage.setItem("taches:vue", v);
  }

  async function recharger() {
    try {
      const res = await fetch("/api/tasks");
      // Le choix de vue est garde d'une visite a l'autre, comme ClickUp.
      // Il est relu ici, une fois la page dans le navigateur, et non au
      // premier rendu qui se fait aussi sur le serveur.
      const v = localStorage.getItem("taches:vue");
      if (v === "liste" || v === "tableau") setVue(v);
      const b = await res.json();
      if (!res.ok) throw new Error(b.error ?? "Taches indisponibles.");
      setTaches(b.tasks);
      setPersonnes(b.people);
      setMoi(b.me);
      setErreur(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Taches indisponibles.");
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    // Apres le rendu, pas pendant : la lecture remplit l'etat quand la
    // reponse arrive.
    const premier = setTimeout(recharger, 0);
    // Les autres membres de l'equipe ajoutent et cochent aussi : on
    // relit la liste quand on revient sur l'onglet.
    const auRetour = () => {
      if (document.visibilityState === "visible") recharger();
    };
    document.addEventListener("visibilitychange", auRetour);
    return () => {
      clearTimeout(premier);
      document.removeEventListener("visibilitychange", auRetour);
    };
  }, []);

  const parId = useMemo(() => new Map(personnes.map((p) => [p.id, p])), [personnes]);
  const admin = moi ? estAdmin(moi) : false;

  /**
   * Modifie une tache tout de suite a l'ecran, puis l'enregistre. Si le
   * serveur refuse, la tache reprend son etat d'avant et l'erreur
   * s'affiche : l'ecran ne ment pas sur ce qui est enregistre.
   */
  async function modifier(id: string, changes: Partial<Tache>) {
    const avant = taches.find((t) => t.id === id);
    if (!avant) return;
    setTaches((ts) => ts.map((t) => (t.id === id ? { ...t, ...changes } : t)));
    try {
      const res = await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });
      const b = await res.json();
      if (!res.ok) throw new Error(b.error ?? "Modification refusee.");
      setTaches((ts) => ts.map((t) => (t.id === id ? b.task : t)));
    } catch (e) {
      setTaches((ts) => ts.map((t) => (t.id === id ? avant : t)));
      setErreur(e instanceof Error ? e.message : "Erreur inattendue.");
    }
  }

  async function creer(t: Partial<Tache>): Promise<Tache | null> {
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(t),
      });
      const b = await res.json();
      if (!res.ok) throw new Error(b.error ?? "Creation refusee.");
      setTaches((ts) => [...ts, b.task]);
      return b.task as Tache;
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur inattendue.");
      return null;
    }
  }

  async function supprimer(id: string) {
    try {
      const res = await fetch(`/api/tasks/${id}`, { method: "DELETE" });
      const b = await res.json();
      if (!res.ok) throw new Error(b.error ?? "Suppression refusee.");
      // Les sous-taches partent avec leur tache, dans la base comme ici.
      setTaches((ts) => ts.filter((t) => t.id !== id && t.parentId !== id));
      setOuverte(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur inattendue.");
    }
  }

  // Une sous-tache dont la tache n'est pas visible remonte au premier
  // niveau : elle ne doit pas disparaitre faute de parent.
  const ids = new Set(taches.map((t) => t.id));
  const premierNiveau = taches.filter((t) => !t.parentId || !ids.has(t.parentId));

  const q = recherche.trim().toLowerCase();
  const personneFiltre = personnes.find((p) => p.name === filtrePersonne);
  const visibles = premierNiveau.filter((t) => {
    if (moiSeulement && moi && !t.assigneeIds.includes(moi.id)) return false;
    if (personneFiltre && !t.assigneeIds.includes(personneFiltre.id)) return false;
    if (!q) return true;
    if (t.title.toLowerCase().includes(q)) return true;
    // Une tache reste visible si l'une de ses sous-taches correspond.
    return taches.some((s) => s.parentId === t.id && s.title.toLowerCase().includes(q));
  });

  const ouverteTache = ouverte ? taches.find((t) => t.id === ouverte) : null;
  const total = premierNiveau.length;
  const terminees = premierNiveau.filter((t) => t.status === "termine").length;

  return (
    <div className="scrollbar-hide flex-1 overflow-y-auto bg-gray-50 px-4 py-4 lg:px-6 lg:py-5">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100">
            <ListChecks className="h-4 w-4 text-gray-600" />
          </div>
          <div>
            <h1 className="text-h1 font-semibold text-gray-900">Taches</h1>
            <p className="text-[13px] text-gray-500">
              <span className="font-mono">{total}</span> taches
              {total > 0 && (
                <>
                  {" "}· <span className="font-mono">{terminees}</span> terminees
                </>
              )}
              {!admin && moi && " · vos taches uniquement"}
            </p>
          </div>
        </div>
        <button
          onClick={async () => {
            const t = await creer({ title: "Nouvelle tache", status: "a_faire" });
            if (t) setOuverte(t.id);
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-gray-800 sm:w-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          Nouvelle tache
        </button>
      </div>

      {/* Barre d'outils : vues a gauche, filtres a droite */}
      <div className="mb-4 flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <div className="flex shrink-0 items-center gap-1 rounded-lg border border-gray-200 bg-white p-0.5">
          <BoutonVue actif={vue === "liste"} onClick={() => choisirVue("liste")} icone={List}>
            Liste
          </BoutonVue>
          <BoutonVue actif={vue === "tableau"} onClick={() => choisirVue("tableau")} icone={Columns3}>
            Tableau
          </BoutonVue>
        </div>
        <div className="relative w-full lg:min-w-[240px] lg:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher une tache..."
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-[13px] text-gray-700 placeholder:text-gray-400 focus:border-blue-400 focus:outline-none"
          />
        </div>
        {admin && (
          <>
            <button
              onClick={() => setMoiSeulement((v) => !v)}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-[13px] font-medium ${
                moiSeulement
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              <User className="h-3.5 w-3.5" />
              Moi
            </button>
            <div className="lg:w-56">
              <SelectDropdown
                variant="chip"
                icon={User}
                pinnedLabel={TOUS}
                options={personnes.map((p) => p.name)}
                value={filtrePersonne}
                onSelect={setFiltrePersonne}
                searchable
                searchPlaceholder="Chercher une personne..."
              />
            </div>
          </>
        )}
      </div>

      {erreur && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{erreur}</span>
          <button onClick={() => setErreur(null)} className="text-[12px] font-medium hover:underline">
            Fermer
          </button>
        </div>
      )}

      {chargement ? (
        <div className="flex items-center justify-center py-20 text-gray-400">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : vue === "liste" ? (
        <VueListe
          taches={visibles}
          toutes={taches}
          personnes={parId}
          admin={admin}
          onModifier={modifier}
          onCreer={creer}
          onOuvrir={setOuverte}
        />
      ) : (
        <VueTableau
          taches={visibles}
          toutes={taches}
          personnes={parId}
          admin={admin}
          onModifier={modifier}
          onCreer={creer}
          onOuvrir={setOuverte}
        />
      )}

      {ouverteTache && moi && (
        <TaskDetailModal
          tache={ouverteTache}
          taches={taches}
          personnes={parId}
          moi={moi}
          onModifier={modifier}
          onCreer={creer}
          onSupprimer={supprimer}
          onOuvrir={setOuverte}
          onFermer={() => setOuverte(null)}
        />
      )}
    </div>
  );
}

function BoutonVue({
  actif,
  onClick,
  icone: Icone,
  children,
}: {
  actif: boolean;
  onClick: () => void;
  icone: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors lg:flex-none ${
        actif ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-100"
      }`}
    >
      <Icone className="h-3.5 w-3.5" />
      {children}
    </button>
  );
}

type PropsVue = {
  taches: Tache[];
  toutes: Tache[];
  personnes: Map<string, Personne>;
  admin: boolean;
  onModifier: (id: string, changes: Partial<Tache>) => Promise<void>;
  onCreer: (t: Partial<Tache>) => Promise<Tache | null>;
  onOuvrir: (id: string) => void;
};

/** Ajout rapide en bas d'un groupe ou d'une colonne, comme ClickUp. */
function AjoutRapide({
  statut,
  onCreer,
  carte = false,
}: {
  statut: StatutTache;
  onCreer: PropsVue["onCreer"];
  carte?: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [titre, setTitre] = useState("");
  const [envoi, setEnvoi] = useState(false);

  async function valider() {
    const v = titre.trim();
    if (!v) {
      setOuvert(false);
      return;
    }
    setEnvoi(true);
    try {
      const t = await onCreer({ title: v, status: statut });
      if (t) setTitre("");
    } finally {
      setEnvoi(false);
    }
  }

  if (!ouvert) {
    return (
      <button
        onClick={() => setOuvert(true)}
        className={`flex w-full items-center gap-1.5 text-[12.5px] text-gray-400 hover:text-gray-700 ${
          carte ? "rounded-lg px-2 py-2 hover:bg-white" : "px-4 py-2 hover:bg-gray-50"
        }`}
      >
        <Plus className="h-3.5 w-3.5" />
        Ajouter une tache
      </button>
    );
  }
  return (
    <div
      className={`flex items-center gap-2 ${
        carte ? "rounded-lg border border-blue-400 bg-white px-2.5 py-2" : "px-4 py-2"
      }`}
    >
      {envoi ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-400" />
      ) : (
        <Plus className="h-3.5 w-3.5 text-gray-400" />
      )}
      <input
        autoFocus
        value={titre}
        onChange={(e) => setTitre(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") valider();
          if (e.key === "Escape") {
            setTitre("");
            setOuvert(false);
          }
        }}
        onBlur={() => {
          if (!titre.trim()) setOuvert(false);
        }}
        disabled={envoi}
        placeholder="Nom de la tache, puis Entree"
        className="min-w-0 flex-1 bg-transparent text-[13px] text-gray-700 placeholder:text-gray-400 focus:outline-none"
      />
      <button
        onMouseDown={(e) => e.preventDefault()}
        onClick={valider}
        disabled={envoi}
        className="rounded-md bg-blue-600 px-2.5 py-1 text-[12px] font-medium text-white hover:bg-blue-700 disabled:opacity-60"
      >
        Enregistrer
      </button>
    </div>
  );
}

const GRILLE = "grid grid-cols-[minmax(0,1fr)_110px_110px_80px] items-center gap-2";

function VueListe({ taches, toutes, personnes, admin, onModifier, onCreer, onOuvrir }: PropsVue) {
  // Les terminees sont repliees par defaut, comme le groupe "Closed"
  // de ClickUp : on vient pour ce qui reste a faire.
  const [replies, setReplies] = useState<Set<StatutTache>>(new Set(["termine"]));
  const [deplies, setDeplies] = useState<Set<string>>(new Set());
  const aujourdhui = moroccoDate();

  const basculer = <T,>(set: Set<T>, v: T) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };

  function ligne(t: Tache, niveau: number): React.ReactNode {
    const filles = trierTaches(toutes.filter((s) => s.parentId === t.id));
    const ouvert = deplies.has(t.id);
    const faites = filles.filter((s) => s.status === "termine").length;
    return (
      <div key={t.id}>
        <div className={`${GRILLE} group border-b border-gray-100 px-4 py-1.5 hover:bg-gray-50`}>
          <div className="flex min-w-0 items-center gap-2" style={{ paddingLeft: niveau * 26 }}>
            <span className="flex w-4 shrink-0 justify-center">
              {filles.length > 0 && (
                <button
                  onClick={() => setDeplies((d) => basculer(d, t.id))}
                  className="rounded text-gray-400 hover:bg-gray-200 hover:text-gray-700"
                >
                  {ouvert ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>
              )}
            </span>
            <MenuStatut statut={t.status} onChange={(s) => onModifier(t.id, { status: s })} />
            <button
              onClick={() => onOuvrir(t.id)}
              className={`min-w-0 truncate text-left text-[13px] hover:text-blue-600 ${
                t.status === "termine" ? "text-gray-400 line-through" : "text-gray-800"
              }`}
            >
              {t.title}
            </button>
            {filles.length > 0 && (
              <button
                onClick={() => setDeplies((d) => basculer(d, t.id))}
                title="Sous-taches"
                className="flex shrink-0 items-center gap-0.5 rounded px-1 text-[11px] text-gray-400 hover:bg-gray-200"
              >
                <GitBranch className="h-3 w-3" />
                {faites}/{filles.length}
              </button>
            )}
            {t.commentCount > 0 && (
              <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-gray-400">
                <MessageSquare className="h-3 w-3" />
                {t.commentCount}
              </span>
            )}
          </div>
          <MenuAssignes
            ids={t.assigneeIds}
            personnes={personnes}
            modifiable={admin}
            onChange={(ids) => onModifier(t.id, { assigneeIds: ids })}
          />
          <MenuEcheance
            jour={t.dueDate}
            enRetard={enRetard(t, aujourdhui)}
            onChange={(j) => onModifier(t.id, { dueDate: j })}
          />
          <MenuPriorite priorite={t.priority} onChange={(p) => onModifier(t.id, { priority: p })} />
        </div>
        {ouvert && filles.map((f) => ligne(f, niveau + 1))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {STATUTS.map((s) => {
        const groupe = trierTaches(taches.filter((t) => t.status === s.key));
        const replie = replies.has(s.key);
        return (
          <div key={s.key} className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <div className="min-w-[560px]">
              <div className="flex items-center gap-2 px-4 py-2.5">
                <button
                  onClick={() => setReplies((r) => basculer(r, s.key))}
                  className="rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                >
                  {replie ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                <PastilleStatut statut={s.key} />
                <span className="text-[12px] text-gray-400">{groupe.length}</span>
              </div>
              {!replie && (
                <>
                  <div className={`${GRILLE} border-y border-gray-100 px-4 py-1.5 text-[11px] font-medium text-gray-400`}>
                    <span className="pl-6">Nom</span>
                    <span>Assigne</span>
                    <span>Echeance</span>
                    <span>Priorite</span>
                  </div>
                  {groupe.map((t) => ligne(t, 0))}
                  <AjoutRapide statut={s.key} onCreer={onCreer} />
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function VueTableau({ taches, toutes, personnes, admin, onModifier, onCreer, onOuvrir }: PropsVue) {
  const [glissee, setGlissee] = useState<string | null>(null);
  const [cible, setCible] = useState<{ statut: StatutTache; avant: string | null } | null>(null);
  const aujourdhui = moroccoDate();

  /**
   * Pose la carte glissee dans la colonne, avant la carte survolee ou
   * en bas. Seule sa position change dans la base : les autres cartes
   * gardent la leur.
   */
  function deposer(statut: StatutTache, avantId: string | null) {
    const id = glissee;
    setGlissee(null);
    setCible(null);
    if (!id || id === avantId) return;
    const colonne = trierTaches(taches.filter((t) => t.status === statut && t.id !== id));
    const index = avantId ? colonne.findIndex((t) => t.id === avantId) : colonne.length;
    const precedente = index > 0 ? colonne[index - 1].position : null;
    const suivante = index >= 0 && index < colonne.length ? colonne[index].position : null;
    const tache = taches.find((t) => t.id === id);
    if (!tache) return;
    const changes: Partial<Tache> = { position: positionEntre(precedente, suivante) };
    if (tache.status !== statut) changes.status = statut;
    onModifier(id, changes);
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-3">
      {STATUTS.map((s) => {
        const colonne = trierTaches(taches.filter((t) => t.status === s.key));
        const survol = cible?.statut === s.key;
        return (
          <div
            key={s.key}
            onDragOver={(e) => {
              e.preventDefault();
              if (!survol || cible?.avant !== null) setCible({ statut: s.key, avant: null });
            }}
            onDrop={(e) => {
              e.preventDefault();
              deposer(s.key, cible?.statut === s.key ? cible.avant : null);
            }}
            className={`flex w-[280px] shrink-0 flex-col rounded-xl border-t-[3px] bg-gray-100/70 p-2 transition-colors ${
              survol ? "bg-blue-50" : ""
            }`}
            style={{ borderTopColor: statutDe(s.key).couleur }}
          >
            <div className="mb-2 flex items-center gap-2 px-1 pt-1">
              <PastilleStatut statut={s.key} />
              <span className="text-[12px] text-gray-500">{colonne.length}</span>
            </div>
            <div className="flex flex-col gap-2">
              {colonne.map((t) => {
                const filles = toutes.filter((f) => f.parentId === t.id);
                const faites = filles.filter((f) => f.status === "termine").length;
                return (
                  <div key={t.id}>
                    {survol && cible?.avant === t.id && glissee !== t.id && (
                      <div className="mb-2 h-1 rounded-full bg-blue-500" />
                    )}
                    <div
                      draggable
                      onDragStart={(e) => {
                        setGlissee(t.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setGlissee(null);
                        setCible(null);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (cible?.avant !== t.id) setCible({ statut: s.key, avant: t.id });
                      }}
                      onClick={() => onOuvrir(t.id)}
                      className={`cursor-pointer rounded-lg border border-gray-200 bg-white p-3 shadow-sm hover:border-gray-300 hover:shadow ${
                        glissee === t.id ? "opacity-40" : ""
                      }`}
                    >
                      <p
                        className={`text-[13px] font-medium ${
                          t.status === "termine" ? "text-gray-400 line-through" : "text-gray-800"
                        }`}
                      >
                        {t.title}
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <span onClick={(e) => e.stopPropagation()} className="flex items-center">
                          <MenuAssignes
                            ids={t.assigneeIds}
                            personnes={personnes}
                            modifiable={admin}
                            onChange={(ids) => onModifier(t.id, { assigneeIds: ids })}
                          />
                        </span>
                        {t.dueDate && (
                          <span
                            className={`text-[11.5px] ${
                              enRetard(t, aujourdhui) ? "font-medium text-red-600" : "text-gray-500"
                            }`}
                          >
                            {libelleEcheance(t.dueDate, aujourdhui)}
                          </span>
                        )}
                        {t.priority && <DrapeauPriorite priorite={t.priority} />}
                        <span className="ml-auto flex items-center gap-2 text-[11px] text-gray-400">
                          {filles.length > 0 && (
                            <span className="flex items-center gap-0.5">
                              <GitBranch className="h-3 w-3" />
                              {faites}/{filles.length}
                            </span>
                          )}
                          {t.commentCount > 0 && (
                            <span className="flex items-center gap-0.5">
                              <MessageSquare className="h-3 w-3" />
                              {t.commentCount}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
              {survol && cible?.avant === null && glissee && (
                <div className="h-1 rounded-full bg-blue-500" />
              )}
              <AjoutRapide statut={s.key} onCreer={onCreer} carte />
            </div>
          </div>
        );
      })}
    </div>
  );
}
