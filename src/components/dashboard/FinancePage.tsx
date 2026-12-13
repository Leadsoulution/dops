import { DollarSign } from "lucide-react";

/**
 * Finance : page volontairement vide.
 *
 * Les cartes, les onglets et les calculs ont ete retires a la demande.
 * L'ancienne version reste dans l'historique git (commit 6a1ccc1), et
 * les tables `expenses` et `capital_movements` existent toujours, vides.
 */
export default function FinancePage() {
  return (
    <div className="scrollbar-hide flex-1 overflow-y-auto bg-gray-50 px-4 py-4 lg:px-6 lg:py-5">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100">
          <DollarSign className="h-4 w-4 text-gray-600" />
        </div>
        <h1 className="text-h1 font-semibold text-gray-900">Finance</h1>
      </div>
    </div>
  );
}
