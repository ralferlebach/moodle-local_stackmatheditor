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
# CI helper of a11y-nvda.yml (#103, #106): the quick tunnel to the synthetic test site, and the
# check that a host name of such a tunnel answers.
#
#   bash quick-tunnel.sh open <cloudflared> <local url>   prints the URL of a tunnel that delivers
#                                                         requests to the site (any HTTP status:
#                                                         Moodle's wwwroot is not the tunnel yet)
#   bash quick-tunnel.sh wait <url> [flush]               exit 0 when <url>/login/index.php answers 200
#
# Run 49596540339 (15 December 2026): the tunnel registered and published its URL, the local
# server answered 200, and not one request came through the tunnel - 30 probes, each "HTTP 000".
# A quick tunnel's host name exists in public DNS only some seconds after the URL is printed. A
# probe in that gap asks the runner's own resolver, which then caches "no such host" (negative
# caching) and keeps answering it for minutes, while the tunnel itself is up. So:
# - "wait" first asks a public resolver directly (nslookup, on Linux and in Git Bash on Windows)
#   until the name resolves, only then flushes the runner's cache ("flush") and probes with curl;
# - every probe reports curl's own error text, so a DNS, TLS or HTTP failure reads as what it is
#   instead of "HTTP 000";
# - "open" provisions a new tunnel for the two answers of the service that are worth a second
#   request - 429 (provisioning refused, run 48559123651) and a name that never resolves - and for
#   nothing else. Nothing of the tests is repeated, and a site that cannot be reached is a failure.
#
# @copyright 2026 Ralf Erlebach
# @license   https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later

set -u

# Whether a public resolver knows the host name: Cloudflare's or Google's (run 49796468128, 16
# December 2026: four tunnels in a row whose names 1.1.1.1 did not know after 90 s each - the
# tunnels themselves had registered; which resolver answered what is printed then, see below).
resolved() {
    local server
    for server in 1.1.1.1 8.8.8.8; do
        nslookup "$1" "$server" 2>/dev/null | sed -n '/^Name:/,$p' | grep -qE 'Address(es)?:' && return 0
    done
    return 1
}
# What the public resolvers answer for the host name, for the log of a name that never resolved.
answers() {
    local server
    for server in 1.1.1.1 8.8.8.8; do
        echo "quick-tunnel: nslookup $1 $server:" >&2
        nslookup "$1" "$server" 2>&1 | sed 's/^/    /' >&2
    done
}

# Drop the runner's cached answers (Linux: systemd-resolved; Windows: the DNS client).
flush() {
    if command -v resolvectl >/dev/null 2>&1; then
        sudo resolvectl flush-caches 2>/dev/null || true
    elif command -v ipconfig >/dev/null 2>&1; then
        ipconfig //flushdns >/dev/null 2>&1 || true
    fi
}

# wait_for <url> [flush] [any]: the name resolves publicly, then the login page answers through it
# - 200, or with "any" any HTTP status (the request reached the site).
wait_for() {
    local url="$1" host code err=''
    host=$(printf '%s' "$url" | sed -E 's#^https?://##; s#/.*$##')
    for _ in $(seq 1 45); do
        resolved "$host" && break
        sleep 2
    done
    if ! resolved "$host"; then
        echo "quick-tunnel: $host is not in public DNS after 90 s" >&2
        answers "$host"
        return 2
    fi
    [ "${2:-}" = "flush" ] && flush
    for _ in $(seq 1 20); do
        code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$url/login/index.php" 2>/tmp/quick-tunnel-curl.err || true)
        if [ "$code" = "200" ] || { [ "${3:-}" = "any" ] && [ "$code" != "000" ]; }; then
            echo "quick-tunnel: $url answers HTTP $code"
            return 0
        fi
        err=$(tr '\n' ' ' < /tmp/quick-tunnel-curl.err)
        sleep 3
    done
    echo "quick-tunnel: $url answers HTTP $code (${err:-no curl error}) after 20 probes" >&2
    return 1
}

# open <cloudflared> <local url>: start a quick tunnel and print its URL once it answers.
open_tunnel() {
    local bin="$1" local_url="$2" url attempt rc
    for attempt in 1 2 3 4; do
        setsid nohup "$bin" tunnel --no-autoupdate --url "$local_url" > /tmp/cloudflared.log 2>&1 < /dev/null &
        echo $! > /tmp/cloudflared.pid
        url=''
        for _ in $(seq 1 60); do
            url=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' /tmp/cloudflared.log 2>/dev/null | head -1 || true)
            [ -n "$url" ] && break
            grep -q 'status 429' /tmp/cloudflared.log && break
            sleep 2
        done
        cat /tmp/cloudflared.log >> /tmp/cloudflared-attempts.log
        if [ -n "$url" ]; then
            wait_for "$url" flush any >&2
            rc=$?
            if [ "$rc" = 0 ]; then
                echo "$url"
                return 0
            fi
            # Only a name that never resolved is worth a new tunnel; a resolved name that does not
            # answer is the site's or the tunnel's failure and ends here.
            if [ "$rc" != 2 ]; then
                tail -40 /tmp/cloudflared.log >&2
                return 1
            fi
            echo "::warning::the tunnel name $url never resolved (attempt $attempt); opening a new tunnel" >&2
        elif ! grep -q 'status 429' /tmp/cloudflared.log; then
            echo "quick-tunnel: the tunnel did not come up (attempt $attempt):" >&2
            tail -40 /tmp/cloudflared.log >&2
            return 1
        else
            echo "::warning::trycloudflare.com answered 429 (attempt $attempt)" >&2
        fi
        kill "$(cat /tmp/cloudflared.pid)" 2>/dev/null || true
        [ "$attempt" = 4 ] && break
        sleep $((attempt * 60))
    done
    echo "quick-tunnel: no reachable tunnel after 4 attempts" >&2
    return 1
}

case "${1:-}" in
    open)
        open_tunnel "$2" "$3"
        ;;
    wait)
        wait_for "$2" "${3:-}"
        ;;
    *)
        echo "Usage: quick-tunnel.sh open <cloudflared> <local url> | wait <url> [flush]" >&2
        exit 64
        ;;
esac
