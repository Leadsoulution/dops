import { Suspense } from "react";
import ChoixProjet from "@/components/dashboard/ChoixProjet";

export default function ChoisirProjet() {
  return (
    <Suspense>
      <ChoixProjet />
    </Suspense>
  );
}
