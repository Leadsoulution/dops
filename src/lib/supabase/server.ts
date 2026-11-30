import { createClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client, for API routes only.
 *
 * Uses the secret key, which bypasses Row Level Security — it must never
 * be imported from a client component. Same convention as the ForceLog
 * client: the credential is read from the environment here and never
 * reaches the browser.
 */

/**
 * Les reglages Supabase, lus a l'execution.
 *
 * Next.js remplace `process.env.NEXT_PUBLIC_*` par sa valeur litterale
 * au moment du build, y compris dans le code serveur : une variable
 * absente de l'environnement du build est figee a `undefined`, et
 * aucun redemarrage ne la ramene. L'application est alors muree —
 * "Supabase non configure" a la connexion, webhooks en echec — alors
 * que la variable est bien presente dans le panneau de l'hebergeur.
 *
 * Passer par un alias de `process.env` empeche cette substitution :
 * la documentation de Next.js le garantit ("dynamic lookups will not
 * be inlined"). La valeur est donc celle du serveur qui tourne, et un
 * redemarrage suffit a corriger un oubli.
 */
const env = process.env;

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = env.SUPABASE_SECRET_KEY;

export const isSupabaseServerConfigured = Boolean(url && secretKey);

export function getSupabaseServerClient() {
  if (!url || !secretKey) {
    throw new Error(
      "Supabase non configure cote serveur : NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY sont requis."
    );
  }
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
