#!/usr/bin/env bash
# ABEHA Phase 7L — multi-connection concurrency harness (runs INSIDE the supabase_db_ABEHA container).
# Every worker is a separate psql process = separate PostgreSQL connection/backend. Workers block on a shared advisory
# lock held by a controller connection, then all fire at the same instant when the controller releases it.
# Target: the disposable database abeha_p7l_concurrency only.
set -u
DB=abeha_p7l_concurrency
[ "$DB" = "abeha_p7l_concurrency" ] || exit 2
Q() { psql -U postgres -d "$DB" -tAqX -c "$1"; }
ER=e7c00000-0000-4000-a000-000000000001
ALICE=33333333-3333-4333-a333-000000000001
S="p7l_h('sess')"
OUT=/tmp/p7l_conc; rm -rf "$OUT"; mkdir -p "$OUT"

race() { # race <name> <workers> <sql-template; %i = worker index>
  local name=$1 n=$2 tmpl=$3
  psql -U postgres -d "$DB" -tAqX -c "SELECT pg_advisory_lock(7171); SELECT pg_sleep(2);" >/dev/null &
  local ctl=$!
  sleep 0.5
  for i in $(seq 1 "$n"); do
    local sql=${tmpl//%i/$i}
    psql -U postgres -d "$DB" -tAqX -c "SELECT pg_advisory_lock_shared(7171); SELECT pg_advisory_unlock_shared(7171);" \
      -c "SELECT pg_backend_pid() || '|' || ($sql)::text" > "$OUT/$name.$i" 2>&1 &
  done
  wait
  echo "== $name ($n concurrent connections)"
  cat "$OUT/$name".* | grep -v '^t$' | grep -v '^$' | sort | awk -F'|' '{print $2}' | sort | uniq -c
  echo "   distinct backend pids: $(cat "$OUT/$name".* | grep '|' | cut -d'|' -f1 | sort -u | wc -l)"
}

echo "### 1. One challenge, correct code, 10 simultaneous verifiers (distinct receipt digests)"
race verify_same_challenge 10 "rpc_otp_verify('$ER', 'c7c00000-0000-4000-a000-000000000001', $S, '$ALICE', p7l_h('c1code'), p7l_h('C1R%i'))->>'status'"
echo "   receipts minted for C1: $(Q "SELECT count(*) FROM emergency_otp_receipts WHERE receipt_hash IN (SELECT p7l_h('C1R' || g) FROM generate_series(1,10) g)")"

echo "### 2. One challenge, 10 simultaneous WRONG codes (attempt limit 5)"
race wrong_codes 10 "rpc_otp_verify('$ER', 'c7c00000-0000-4000-a000-000000000003', $S, '$ALICE', p7l_h('bad%i'), p7l_h('C3R%i'))->>'status'"
echo "   C3 final: $(Q "SELECT status || ' attempts=' || attempts FROM emergency_otp_challenges WHERE id = 'c7c00000-0000-4000-a000-000000000003'")"

echo "### 3. One verification receipt, 10 simultaneous consumers"
race consume_receipt 10 "rpc_otp_consume_receipt('$ER', p7l_h('R2'), $S, '$ALICE', NULL, 'synthetic_simulation')"

echo "### 4. One pending break-glass request, 8 simultaneous authorizations"
BG=$(Q "SELECT v FROM p7l_ids WHERE k = 'bg'")
race authorize_breakglass 8 "rpc_emergency_v3_authorize('$ER', '$BG', TRUE, NULL, NULL)->>'status'"
echo "   authorization_granted audit rows for BG: $(Q "SELECT count(*) FROM emergency_access_audit WHERE emergency_request_id = '$BG' AND event_type = 'authorization_granted'")"

echo "### 5. One contact request + one request-bound receipt, 8 simultaneous authorizations"
CV=$(Q "SELECT v FROM p7l_ids WHERE k = 'cv'")
race authorize_contact 8 "rpc_emergency_v3_authorize('$ER', '$CV', TRUE, p7l_h('R4'), $S)->>'status'"
echo "   R4 consumed: $(Q "SELECT consumed_purpose FROM emergency_otp_receipts WHERE receipt_hash = p7l_h('R4')")"

echo "### 6. Interleaving proof: A consumes R5 inside an open transaction; B tries meanwhile"
( psql -U postgres -d "$DB" -tAqX -c "BEGIN" -c "SELECT 'A:' || rpc_otp_consume_receipt('$ER', p7l_h('R5'), $S, '$ALICE', NULL, 'synthetic_simulation')" \
    -c "SELECT pg_sleep(3)" -c "COMMIT" > "$OUT/interleave.A" 2>&1 ) &
sleep 1
START=$(date +%s.%N)
psql -U postgres -d "$DB" -tAqX -c "SELECT 'B:' || rpc_otp_consume_receipt('$ER', p7l_h('R5'), $S, '$ALICE', NULL, 'synthetic_simulation')" > "$OUT/interleave.B" 2>&1
END=$(date +%s.%N)
wait
grep -h ':' "$OUT/interleave.A" "$OUT/interleave.B"
echo "   B blocked on A's row lock for ~$(echo "$END - $START" | bc 2>/dev/null || awk "BEGIN{print $END-$START}") s, then saw the committed consumption"

echo "### 7. Bindings, expiry, replay (separate connections, sequential)"
echo "   wrong session  : $(Q "SELECT rpc_otp_verify('$ER', 'c7c00000-0000-4000-a000-000000000001', p7l_h('other'), '$ALICE', p7l_h('c1code'), p7l_h('X1'))->>'status'")"
echo "   wrong patient  : $(Q "SELECT rpc_otp_consume_receipt('$ER', p7l_h('R2'), $S, '33333333-3333-4333-a333-000000000099', NULL, 'synthetic_simulation')")"
echo "   expired receipt: $(Q "SELECT rpc_otp_consume_receipt('$ER', p7l_h('R6'), $S, '$ALICE', NULL, 'synthetic_simulation')")"
echo "   replay R2      : $(Q "SELECT rpc_otp_consume_receipt('$ER', p7l_h('R2'), $S, '$ALICE', NULL, 'synthetic_simulation')")"
echo "   replay R4      : $(Q "SELECT rpc_otp_consume_receipt('$ER', p7l_h('R4'), $S, '$ALICE', '$CV', 'authorize_contact_pathway')")"
echo "   plaintext check: non-hex digests = $(Q "SELECT count(*) FROM emergency_otp_challenges WHERE code_hmac !~ '^[0-9a-f]{64}\$'") / $(Q "SELECT count(*) FROM emergency_otp_receipts WHERE receipt_hash !~ '^[0-9a-f]{64}\$'")"
