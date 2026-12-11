#!/usr/bin/env bash
#
# Rattrapage apres la bascule : recopie du cloud vers le VPS tout ce qui
# a ete cree ou modifie depuis le dernier transferer.sh.
#
#   bash rattraper.sh              # depuis le debut du dernier transfert
#   bash rattraper.sh --voir       # compte seulement, n'ecrit rien
#
# Pour chaque table qui a created_at ou updated_at, les lignes plus
# recentes que le debut du transfert (moins 2 minutes de marge) sont
# inserees, ou ecrasent la ligne de meme id sur le VPS.
#
# Limite connue : une ligne SUPPRIMEE sur le cloud pendant la bascule
# reste presente sur le VPS. Le script les signale (ecart de comptage).
#
# Le cloud n'est jamais modifie.

set -Eeuo pipefail
trap 'echo "ECHEC ligne $LINENO" >&2' ERR

VOIR=0; [ "${1:-}" = "--voir" ] && VOIR=1
. /root/migration/source.env
DERNIER="$(ls -1d /root/migration/20*/ 2>/dev/null | sort | tail -1)"
[ -n "$DERNIER" ] && [ -s "$DERNIER/debut.txt" ] || { echo "Aucun transfert avec heure de debut : lancer transferer.sh d'abord." >&2; exit 1; }
DEPUIS="$(cat "$DERNIER/debut.txt")"
D="$DERNIER/rattrapage-$(date +%H%M%S)"; mkdir -p "$D"; cd "$D"

SRC_CO=(-h "$SRC_HOST" -p 5432 -U "postgres.$SRC_REF" -d postgres)
SRC_ENV=(-e "PGPASSWORD=$SRC_PW" -e PGSSLMODE=require)
src_q() { docker exec "${SRC_ENV[@]}" supabase-db psql "${SRC_CO[@]}" -tA -v ON_ERROR_STOP=1 -c "$1"; }
dst_q() { docker exec supabase-db psql -U postgres -d postgres -tA -v ON_ERROR_STOP=1 -c "$1"; }

echo "Rattrapage depuis $DEPUIS (moins 2 min de marge)  — transfert : $DERNIER"
[ "$VOIR" = 1 ] && echo "(mode --voir : rien n'est ecrit)"

# Les comptes d'abord : profiles en depend.
TABLES="auth.users auth.identities $(dst_q "select string_agg('public.'||tablename, ' ' order by tablename) from pg_tables where schemaname='public'")"
TOTAL=0
for T in $TABLES; do
  SCH="${T%%.*}"; TAB="${T#*.}"
  COLS="$(dst_q "select string_agg(column_name, ',') from information_schema.columns
                 where table_schema='$SCH' and table_name='$TAB' and column_name in ('created_at','updated_at')")"
  [ -n "$COLS" ] || continue
  COND="$(sed -E "s/([a-z_]+)/\1 > timestamptz '$DEPUIS' - interval '2 minutes'/g; s/,/ or /g" <<<"$COLS")"
  N="$(src_q "select count(*) from $T where $COND")"
  [ "$N" -gt 0 ] || continue
  printf '   %-30s %s ligne(s)\n' "$T" "$N"
  TOTAL=$((TOTAL + N))
  [ "$VOIR" = 1 ] && continue

  # Colonnes ecrivables (pas les generees), dans l'ordre du VPS.
  LISTE="$(dst_q "select string_agg(quote_ident(attname), ',' order by attnum) from pg_attribute
                  where attrelid='$T'::regclass and attnum>0 and not attisdropped and attgenerated=''")"
  MAJ="$(dst_q "select string_agg(format('%1\$I = excluded.%1\$I', attname), ',' order by attnum) from pg_attribute
                where attrelid='$T'::regclass and attnum>0 and not attisdropped and attgenerated='' and attname<>'id'")"
  docker exec "${SRC_ENV[@]}" supabase-db psql "${SRC_CO[@]}" -v ON_ERROR_STOP=1 \
    -c "\\copy (select $LISTE from $T where $COND) to stdout" > "$TAB.copy"
  # supabase_admin + replica : ni les declencheurs (updated_at, journaux)
  # ni l'ordre des cles etrangeres ne doivent modifier ce qu'on recopie.
  { echo "begin; set local session_replication_role = replica;"
    echo "create temp table tmp_rattrapage as select $LISTE from $T limit 0;"
    echo "\\copy tmp_rattrapage from stdin"
    cat "$TAB.copy"; echo '\.'
    # Apres la bascule, les agents travaillent deja sur le VPS : une ligne
    # du cloud n'ecrase celle du VPS que si elle est plus recente. Sans
    # updated_at, on n'ajoute que les lignes absentes.
    if [[ ",$COLS," == *",updated_at,"* ]]; then
      echo "insert into $T ($LISTE) select $LISTE from tmp_rattrapage on conflict (id) do update set $MAJ where $T.updated_at < excluded.updated_at;"
    else
      echo "insert into $T ($LISTE) select $LISTE from tmp_rattrapage on conflict (id) do nothing;"
    fi
    echo "commit;"; } | docker exec -i supabase-db psql -U supabase_admin -d postgres -q -v ON_ERROR_STOP=1 -o /dev/null
done
echo "   => $TOTAL ligne(s) $([ "$VOIR" = 1 ] && echo 'a rattraper' || echo 'rattrapee(s)')"

echo "Comptage final, cloud contre VPS :"
REQ="select string_agg(format('%s=%s', t, (xpath('/row/n/text()', query_to_xml(format('select count(*) n from public.%I', t), false, true, '')))[1]::text), ' ' order by t)
     from (select tablename t from pg_tables where schemaname='public') x"
CLOUD="$(src_q "$REQ")"; VPS="$(dst_q "$REQ")"; ECARTS=0
for paire in $CLOUD; do
  t="${paire%%=*}"; n="${paire#*=}"
  m="$(tr ' ' '\n' <<<"$VPS" | grep -E "^$t=" | cut -d= -f2 || true)"
  [ "$n" = "$m" ] || { printf '   ECART %-25s cloud %s / vps %s\n' "$t" "$n" "${m:-absente}"; ECARTS=$((ECARTS + 1)); }
done
[ "$ECARTS" = 0 ] && echo "   tout correspond" || echo "   $ECARTS ecart(s) : une ligne supprimee sur le cloud reste sur le VPS, ou l'app ecrit encore sur le cloud."
