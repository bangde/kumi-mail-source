#!/usr/bin/env bash
# Stops Kumi Mail: whatever listens on 127.0.0.1:3000 (app), :3080 (proxy) and :3099 (assistant stand-in).
for port in 3000 3080 3099; do
  pid=$(ss -ltnpH "sport = :$port" | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2)
  [ -n "$pid" ] && kill "$pid" && echo "stopped :$port (pid $pid)"
done; true
