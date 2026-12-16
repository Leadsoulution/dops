"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Un numero de telephone, precede de son bouton de copie.
 *
 * La coche ne s'affiche qu'une fois la copie reussie : un navigateur
 * peut la refuser, et l'agent collerait alors un ancien numero en
 * croyant tenir le bon.
 */
export default function PhoneWithCopy({
  phone,
  className = "",
}: {
  phone: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  if (!phone?.trim()) return null;

  async function copier(e: React.MouseEvent) {
    // La ligne entiere ouvre la commande : copier ne doit pas l'ouvrir.
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(phone.trim());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const Icone = copied ? Check : Copy;
  const texte = copied ? "Numero copie" : "Copier le numero";

  return (
    <div className={`flex items-center gap-1 font-mono text-gray-400 ${className}`}>
      {/* La marge negative agrandit la zone du doigt sans decaler le texte. */}
      <button
        type="button"
        onClick={copier}
        title={texte}
        aria-label={texte}
        className={`-my-1.5 -ml-1.5 shrink-0 rounded-md p-1.5 hover:bg-gray-100 ${
          copied ? "text-emerald-600" : "text-gray-400 hover:text-gray-600"
        }`}
      >
        <Icone className="h-3.5 w-3.5" />
      </button>
      <span>{phone}</span>
    </div>
  );
}
