#!/bin/sh
set -eu

if [ "$#" -ne 1 ] || [ ! -r "$1" ]; then
    printf 'Usage: %s /path/to/private/request.conf\n' "$0" >&2
    exit 2
fi

curl_exit=0
http_status=$(
    curl --config "$1" \
        --silent --show-error --fail \
        --connect-timeout 10 --max-time 30 \
        --retry 2 --retry-delay 5 \
        --output /dev/null --write-out '%{http_code}'
) || curl_exit=$?

timestamp=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
if [ "$curl_exit" -ne 0 ]; then
    printf '%s Supabase keepalive failed: curl=%s http=%s\n' \
        "$timestamp" "$curl_exit" "$http_status" >&2
    exit "$curl_exit"
fi

case "$http_status" in
    2??) printf '%s Supabase keepalive OK: http=%s\n' "$timestamp" "$http_status" ;;
    *)
        printf '%s Supabase keepalive failed: http=%s\n' "$timestamp" "$http_status" >&2
        exit 1
        ;;
esac
