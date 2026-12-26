#!/bin/sh
set -eu
cat /etc/os-release
nproc
free -h
df -h /
uptime
ss -ltn
for port in 3000 3100; do
  curl --max-time 4 -o /dev/null -sS -w "$port HTTP %{http_code}, %{time_total} seconds\n" "http://127.0.0.1:$port/"
done
if ss -H -ltn | grep -Eq ':(3200|8200)[[:space:]]'; then
  echo "Check port ownership before installing."
  exit 1
fi

