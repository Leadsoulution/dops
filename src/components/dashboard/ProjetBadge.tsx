/**
 * L'etiquette du projet d'une commande : sa couleur et son nom. Les
 * commandes de plusieurs projets se melent dans la meme liste ; c'est
 * elle qui dit d'un coup d'oeil de quelle boutique vient le client.
 */
export default function ProjetBadge({ nom, couleur }: { nom: string; couleur?: string }) {
  const c = couleur ?? "#475569";
  return (
    <span
      className="mt-1 flex w-fit max-w-[120px] items-center gap-1 rounded-full px-1.5 py-0.5 font-sans text-[10.5px] font-semibold"
      style={{ background: `${c}14`, color: c }}
      title={`Projet ${nom}`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c }} />
      <span className="truncate">{nom}</span>
    </span>
  );
}
