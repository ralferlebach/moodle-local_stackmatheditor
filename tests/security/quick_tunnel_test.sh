#!/bin/bash
# This file is part of Moodle - https://moodle.org/
#
# Moodle is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# Moodle is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with Moodle.  If not, see <https://www.gnu.org/licenses/>.
#
# Tests of .github/quick-tunnel.sh (#103), with stand-ins for nslookup, curl, sleep and cloudflared
# - no network, no waiting:
#
#   bash tests/security/quick_tunnel_test.sh
#
# Runs 49796468128 and 49892492394: Cloudflare published the names of new quick tunnels minutes late
# (cloudflare/cloudflared#1835); the script gave each tunnel 90 s, so every tunnel was replaced
# before its name existed and no NVDA test ran. Checked here:
# - a name that appears after five minutes is taken: one tunnel, no second one;
# - the host name is asked at the zone's name servers only, never at a public resolver (whose
#   negative cache would outlast the record); the public resolver is asked for the name servers;
# - without name servers of the zone, the public resolvers are the fallback;
# - a name that never appears ends after the wait (exit 2) with the servers' answers, and "open"
#   gives up after three tunnels with exit 1;
# - a name that appears, but whose site does not answer, is no reason for a new tunnel.
#
# @copyright 2026 Ralf Erlebach
# @license   https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later

set -u
root=$(cd "$(dirname "$0")/../.." && pwd)
script="$root/.github/quick-tunnel.sh"
tmp=$(mktemp -d)
trap 'pkill -f "$tmp/bin/cloudflared" 2>/dev/null; rm -rf "$tmp"' EXIT
pass=0
fail=0
mkdir -p "$tmp/bin"

# nslookup: "-type=NS zone server" answers the zone's name servers (unless $tmp/no-ns exists);
# "host server" answers NXDOMAIN until the host was asked $tmp/after times, then an address.
# Every call is logged.
cat > "$tmp/bin/nslookup" <<EOF
#!/bin/bash
echo "\$*" >> "$tmp/nslookup.log"
if [ "\$1" = "-type=NS" ]; then
    [ -e "$tmp/no-ns" ] && { echo "** server can't find \$2: SERVFAIL"; exit 1; }
    printf 'Server:\t\t%s\nAddress:\t%s#53\n\nNon-authoritative answer:\n%s\tnameserver = amy.ns.cloudflare.com.\n%s\tnameserver = bob.ns.cloudflare.com.\n' "\$3" "\$3" "\$2" "\$2"
    exit 0
fi
count=\$(( \$(cat "$tmp/count" 2>/dev/null || echo 0) + 1 ))
echo "\$count" > "$tmp/count"
printf 'Server:\t\t%s\nAddress:\t%s#53\n\n' "\$2" "\$2"
if [ "\$count" -gt "\$(cat "$tmp/after")" ]; then
    printf 'Name:\t%s\nAddress: 104.16.230.132\n' "\$1"
else
    echo "** server can't find \$1: NXDOMAIN"
    exit 1
fi
EOF
# sleep: no waiting, the seconds are added up.
cat > "$tmp/bin/sleep" <<EOF
#!/bin/bash
echo "\$1" >> "$tmp/slept.log"
EOF
# curl: the status in $tmp/status.
cat > "$tmp/bin/curl" <<EOF
#!/bin/bash
cat "$tmp/status"
EOF
# cloudflared: prints a new tunnel URL and stays up.
cat > "$tmp/bin/cloudflared" <<EOF
#!/bin/bash
n=\$(( \$(cat "$tmp/tunnels" 2>/dev/null || echo 0) + 1 ))
echo "\$n" > "$tmp/tunnels"
echo "INF |  https://tunnel-\$n-name.trycloudflare.com  |"
exec /bin/sleep 600
EOF
chmod +x "$tmp/bin/"*

# reset <polls before the name exists> <curl status>
reset() {
    rm -f "$tmp/count" "$tmp/tunnels" "$tmp/nslookup.log" "$tmp/slept.log" "$tmp/no-ns" /tmp/cloudflared-attempts.log
    echo "$1" > "$tmp/after"
    echo "$2" > "$tmp/status"
}
run() {
    PATH="$tmp/bin:$PATH" bash "$script" "$@" > "$tmp/out" 2> "$tmp/err"
}
check() {
    local label="$1"
    shift
    if "$@"; then
        pass=$((pass + 1))
        echo "ok    $label"
    else
        fail=$((fail + 1))
        echo "FAIL  $label"
        sed 's/^/      /' "$tmp/err" | tail -8
    fi
}
slept() {
    awk '{s += $1} END {print s + 0}' "$tmp/slept.log" 2>/dev/null
}

# A name that appears after 5 minutes (60 polls of 5 s, each asking both name servers): taken, with
# the first tunnel.
reset 120 200
run open "$tmp/bin/cloudflared" http://127.0.0.1:8000
check "open: a name that appears after 5 minutes is taken (exit 0)" test $? = 0
check "open: the URL of the first tunnel" grep -qx 'https://tunnel-1-name.trycloudflare.com' "$tmp/out"
check "open: no second tunnel" test "$(cat "$tmp/tunnels")" = 1
check "open: the waiting is logged" grep -q 'is in DNS after 300 s' "$tmp/err"
check "the host name is asked at the zone's name servers only" \
    bash -c "! grep -E 'tunnel-1-name.trycloudflare.com (1.1.1.1|8.8.8.8)' '$tmp/nslookup.log' && grep -q 'tunnel-1-name.trycloudflare.com amy.ns.cloudflare.com' '$tmp/nslookup.log'"
check "the zone's name servers are looked up once, at a public resolver" \
    test "$(grep -c '^-type=NS trycloudflare.com 1.1.1.1$' "$tmp/nslookup.log")" = 1

# wait: a name that never appears ends after SME_TUNNEL_DNS_WAIT with the servers' answers.
reset 100000 200
SME_TUNNEL_DNS_WAIT=60 run wait https://x-y.trycloudflare.com
check "wait: a name that never appears ends with exit 2" test $? = 2
check "wait: after the given seconds" grep -q 'not in DNS after 60 s' "$tmp/err"
check "wait: the answers of both name servers are logged" \
    bash -c "grep -q 'nslookup x-y.trycloudflare.com amy.ns.cloudflare.com' '$tmp/err' && grep -q 'nslookup x-y.trycloudflare.com bob.ns.cloudflare.com' '$tmp/err'"
check "wait: 12 minutes by default" grep -q 'SME_TUNNEL_DNS_WAIT:-720' "$script"

# Without name servers of the zone, the public resolvers.
reset 2 200
touch "$tmp/no-ns"
run wait https://x-y.trycloudflare.com
check "wait: without the zone's name servers, the public resolvers (exit 0)" test $? = 0
check "wait: asked 1.1.1.1 then" grep -q 'x-y.trycloudflare.com 1.1.1.1' "$tmp/nslookup.log"

# open: three tunnels whose names never appear, then exit 1.
reset 100000 200
SME_TUNNEL_DNS_WAIT=10 run open "$tmp/bin/cloudflared" http://127.0.0.1:8000
check "open: names that never appear end with exit 1" test $? = 1
check "open: after three tunnels" test "$(cat "$tmp/tunnels")" = 3
check "open: says so" grep -q 'no reachable tunnel after 3 attempts' "$tmp/err"

# open: a name that appears whose site does not answer is no reason for a new tunnel.
reset 0 000
run open "$tmp/bin/cloudflared" http://127.0.0.1:8000
check "open: a site that does not answer through its tunnel ends with exit 1" test $? = 1
check "open: without a second tunnel" test "$(cat "$tmp/tunnels")" = 1

echo "quick tunnel checks: $pass passed, $fail failed"
[ "$fail" = 0 ]
