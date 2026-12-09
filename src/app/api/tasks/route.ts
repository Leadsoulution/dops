import { creerTache, listerTaches, personnesVisibles } from "@/lib/supabase/taches";
import { avecSession, lireCorps } from "./reponse";

/** Les taches visibles par la personne connectee, et les avatars a montrer. */
export async function GET() {
  return avecSession(async (qui) => {
    const tasks = await listerTaches(qui);
    const people = await personnesVisibles(qui, tasks);
    return { tasks, people, me: { id: qui.id, role: qui.role } };
  });
}

export async function POST(request: Request) {
  return avecSession(async (qui) => ({
    task: await creerTache(qui, await lireCorps(request)),
  }), 201);
}
