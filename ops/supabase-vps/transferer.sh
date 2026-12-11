#!/usr/bin/env bash
#
# Copie la base Orderly de Supabase cloud vers le Supabase auto-heberge
# du VPS (/opt/supabase). A lancer en root sur le VPS :
#
#   bash transferer.sh
#
# Relancable : chaque passage REMPLACE ce qu'il y a sur le VPS par l'etat
# actuel du cloud. C'est voulu : on le lance une fois pour l'essai, puis
# une derniere fois le soir de la bascule. Le cloud, lui, n'est jamais
# modifie : on ne fait qu'y lire.
#
# Ce qui est copie :
#   1. les comptes agents (auth.users, auth.identities), mots de passe
#      chiffres compris : chacun garde son mot de passe ;
#   2. tout le schema public : tables, donnees, index, contraintes,
#      fonctions, declencheurs, droits ;
#   3. les images du bucket product-images ;
#   4. puis les liens https://<ref>.supabase.co enregistres en base sont
#      reecrits vers la nouvelle adresse, sinon les images casseraient.
#
# Ce qui n'est pas copie : les sessions ouvertes. Chaque agent devra se
# reconnecter une fois apres la bascule.
#
# Besoin de /root/migration/source.env (en 600) :
#   SRC_REF=<ref du projet cloud>
#   SRC_PW=<mot de passe de la base cloud>
#   SRC_HOST=aws-1-eu-west-1.pooler.supabase.com

set -Eeuo pipefail
trap 'echo "ECHEC ligne $LINENO" >&2' ERR

. /root/migration/source.env
: "${SRC_REF:?}" "${SRC_PW:?}" "${SRC_HOST:?}"
NOUVEAU="$(grep -E '^SUPABASE_PUBLIC_URL=' /opt/supabase/.env | cut -d= -f2-)"
SECRET="$(grep -E '^SUPABASE_SECRET_KEY=' /opt/supabase/.env | cut -d= -f2-)"
ANCIEN="https://${SRC_REF}.supabase.co"
BUCKET=product-images
API_LOCALE=http://127.0.0.1:8000

D="/root/migration/$(date +%F-%H%M%S)"
mkdir -p "$D"; chmod 700 "$D"; cd "$D"
etape() { printf '\n== %s  %s\n' "$(date +%T)" "$*"; }

# Les outils PostgreSQL 17 sont ceux du conteneur de la base.
SRC_CO=(-h "$SRC_HOST" -p 5432 -U "postgres.$SRC_REF" -d postgres)
SRC_ENV=(-e "PGPASSWORD=$SRC_PW" -e PGSSLMODE=require)
src_q()  { docker exec "${SRC_ENV[@]}" supabase-db psql "${SRC_CO[@]}" -tA -v ON_ERROR_STOP=1 -c "$1"; }
dst_q()  { docker exec supabase-db psql -U postgres -d postgres -tA -v ON_ERROR_STOP=1 -c "$1"; }
admin()  { docker exec -i supabase-db psql -U supabase_admin -d postgres -q -v ON_ERROR_STOP=1 "$@"; }

etape "1. Lecture du cloud (rien n'y est modifie) -> $D"
# L'heure du cloud au debut de la copie : rattraper.sh repartira de la
# pour recuperer ce qui a change pendant la bascule.
src_q "select now()" > debut.txt
docker exec "${SRC_ENV[@]}" supabase-db pg_dump "${SRC_CO[@]}" \
  --format=custom --schema=public --no-owner > public.dump
docker exec "${SRC_ENV[@]}" supabase-db pg_dump "${SRC_CO[@]}" \
  --data-only --disable-triggers --table=auth.users --table=auth.identities > auth.sql
src_q "select name, coalesce(metadata->>'mimetype','application/octet-stream')
       from storage.objects where bucket_id='$BUCKET' order by name" > objets.txt
src_q "select public, coalesce(file_size_limit::text,''), coalesce(array_to_json(allowed_mime_types)::text,'')
       from storage.buckets where id='$BUCKET'" > bucket.txt
echo "   public.dump $(stat -c %s public.dump) o, auth.sql $(stat -c %s auth.sql) o, $(wc -l < objets.txt) image(s)"

etape "2. Comptes agents"
# Le TRUNCATE ... CASCADE vide aussi public.profiles et ce qui en depend :
# l'etape 3 recree tout de toute facon.
{ echo "begin; set client_min_messages = warning;"
  echo "truncate auth.users, auth.identities cascade;"
  cat auth.sql
  echo "commit;"; } | admin -o /dev/null
echo "   $(dst_q 'select count(*) from auth.users') compte(s)"

etape "3. Schema public"
docker cp public.dump supabase-db:/tmp/public.dump
# On ecarte le schema public lui-meme (il existe deja, et --clean le
# supprimerait) et les droits par defaut (le VPS a deja ceux de Supabase,
# et postgres n'a pas le droit de toucher ceux de supabase_admin).
docker exec supabase-db sh -c "pg_restore -l /tmp/public.dump \
  | grep -vE ' SCHEMA - public | DEFAULT ACL ' > /tmp/public.liste"
# On vide d'abord le schema public du VPS (et seulement lui). Pas de
# --clean : pg_restore y tente des DROP TRIGGER sur des tables qui
# n'existent pas encore, et echoue au premier passage.
dst_q "do \$\$ declare r record; begin
  for r in select viewname n from pg_views where schemaname = 'public' loop
    execute format('drop view if exists public.%I cascade', r.n); end loop;
  for r in select tablename n from pg_tables where schemaname = 'public' loop
    execute format('drop table if exists public.%I cascade', r.n); end loop;
  for r in select sequencename n from pg_sequences where schemaname = 'public' loop
    execute format('drop sequence if exists public.%I cascade', r.n); end loop;
  for r in select p.oid::regprocedure f from pg_proc p where p.pronamespace = 'public'::regnamespace loop
    execute format('drop function if exists %s cascade', r.f); end loop;
end \$\$" >/dev/null
# Le Postgres de Supabase cloud pose sur chaque colonne une option
# interne, pg_attver, que le Postgres auto-heberge refuse. Elle ne
# porte aucune donnee : on passe par du SQL et on retire ces lignes.
docker exec supabase-db pg_restore --no-owner -L /tmp/public.liste -f - /tmp/public.dump \
  | grep -vE '^ALTER TABLE ONLY .* ALTER COLUMN .* SET \(pg_attver=[0-9]+\);$' > public.sql
docker exec -i supabase-db psql -U postgres -d postgres -q -v ON_ERROR_STOP=1 -o /dev/null < public.sql
docker exec supabase-db rm -f /tmp/public.dump /tmp/public.liste
echo "   $(dst_q "select count(*) from pg_tables where schemaname='public'") table(s)"

etape "4. Images du bucket $BUCKET"
IFS='|' read -r B_PUBLIC B_LIMITE B_MIMES < bucket.txt
CORPS="{\"id\":\"$BUCKET\",\"name\":\"$BUCKET\",\"public\":$([ "$B_PUBLIC" = t ] && echo true || echo false)"
[ -n "$B_LIMITE" ] && CORPS="$CORPS,\"file_size_limit\":$B_LIMITE"
[ -n "$B_MIMES" ]  && CORPS="$CORPS,\"allowed_mime_types\":$B_MIMES"
CORPS="$CORPS}"
# Creation si absent, sinon mise a jour des reglages.
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API_LOCALE/storage/v1/bucket" \
  -H "apikey: $SECRET" -H "Authorization: Bearer $SECRET" -H 'Content-Type: application/json' -d "$CORPS")
if [ "$code" != 200 ]; then
  curl -sf -o /dev/null -X PUT "$API_LOCALE/storage/v1/bucket/$BUCKET" \
    -H "apikey: $SECRET" -H "Authorization: Bearer $SECRET" -H 'Content-Type: application/json' -d "$CORPS"
fi
mkdir -p images
N=0
while IFS='|' read -r NOM TYPE; do
  [ -n "$NOM" ] || continue
  CHEMIN="$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$NOM")"
  curl -sf -o "images/$N" "$ANCIEN/storage/v1/object/public/$BUCKET/$CHEMIN"
  curl -sf -o /dev/null -X POST "$API_LOCALE/storage/v1/object/$BUCKET/$CHEMIN" \
    -H "apikey: $SECRET" -H "Authorization: Bearer $SECRET" \
    -H "Content-Type: $TYPE" -H 'x-upsert: true' --data-binary "@images/$N"
  N=$((N + 1))
done < objets.txt
echo "   $N image(s) copiee(s)"

etape "5. Liens $ANCIEN -> $NOUVEAU"
# Toutes les colonnes texte, json et tableau du schema public. Les
# declencheurs sont coupes le temps de la reecriture : ce n'est pas une
# modification metier, elle ne doit ni dater ni journaliser quoi que ce soit.
admin <<SQL
set session_replication_role = replica;
do \$\$
declare c record; n bigint; total bigint := 0;
begin
  for c in
    select table_name t, column_name col, data_type, udt_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name in (select tablename from pg_tables where schemaname = 'public')
      and (data_type in ('text','character varying','json','jsonb') or udt_name in ('_text','_varchar'))
  loop
    execute format(
      'update public.%I set %I = replace(%I::text, %L, %L)::%s where %I::text like %L',
      c.t, c.col, c.col, '$ANCIEN', '$NOUVEAU',
      case when c.data_type = 'ARRAY' then c.udt_name::regtype::text
           when c.data_type = 'character varying' then 'text'
           else c.data_type end,
      c.col, '%' || '$ANCIEN' || '%');
    get diagnostics n = row_count;
    if n > 0 then raise notice '   %.% : % ligne(s)', c.t, c.col, n; end if;
    total := total + n;
  end loop;
  raise notice '   % lien(s) reecrit(s) au total', total;
end \$\$;
SQL

etape "6. Verification : nombre de lignes, cloud contre VPS"
REQ="select string_agg(format('%s=%s', t, (xpath('/row/n/text()', query_to_xml(format('select count(*) n from public.%I', t), false, true, '')))[1]::text), ' ' order by t)
     from (select tablename t from pg_tables where schemaname='public') x"
CLOUD="$(src_q "$REQ")"
VPS="$(dst_q "$REQ")"
ECARTS=0
for paire in $CLOUD; do
  t="${paire%%=*}"; n="${paire#*=}"
  m="$(tr ' ' '\n' <<<"$VPS" | grep -E "^$t=" | cut -d= -f2 || true)"
  if [ "$n" = "$m" ]; then printf '   ok   %-28s %s\n' "$t" "$n"
  else printf '   ECART %-27s cloud %s / vps %s\n' "$t" "$n" "${m:-absente}"; ECARTS=$((ECARTS + 1)); fi
done
printf '   comptes : cloud %s / vps %s\n' "$(src_q 'select count(*) from auth.users')" "$(dst_q 'select count(*) from auth.users')"
printf '   images  : cloud %s / vps %s\n' "$(wc -l < objets.txt)" "$(dst_q "select count(*) from storage.objects where bucket_id='$BUCKET'")"
rm -rf images

if [ "$ECARTS" -gt 0 ]; then
  echo; echo "TERMINE AVEC $ECARTS ECART(S). Si l'application tournait pendant la copie, c'est normal pour les tables qui recoivent des commandes."
else
  echo; echo "TERMINE : tout correspond."
fi
