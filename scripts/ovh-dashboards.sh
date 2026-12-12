#!/usr/bin/env bash
# Keep admin consoles local. Container addresses can change after a restart.
set -euo pipefail
host=ubuntu@198.244.233.131
forward=(-L 127.0.0.1:8000:127.0.0.1:8000 -L 127.0.0.1:6001:127.0.0.1:6001 -L 127.0.0.1:6002:127.0.0.1:6002)
for target in umami:3000:3009 uptime-kuma:3001:3001 beszel:8090:8090; do
    IFS=: read -r service port local_port <<< "$target"
    ip=$(ssh "$host" "sudo docker ps --filter name=^/$service- --format '{{.Names}}' | grep -v '^beszel-agent-' | head -1 | xargs -r sudo docker inspect --format '{{range .NetworkSettings.Networks}}{{println .IPAddress}}{{end}}' | head -1")
    [[ "$ip" =~ ^[0-9.]+$ ]] || { echo "Cannot locate $service" >&2; exit 1; }
    forward+=(-L "127.0.0.1:$local_port:$ip:$port")
    echo "$service http://127.0.0.1:$local_port"
done
echo 'Coolify http://127.0.0.1:8000'
exec ssh -o ExitOnForwardFailure=yes -N "${forward[@]}" "$host"
