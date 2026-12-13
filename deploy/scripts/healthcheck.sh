#!/usr/bin/env bash
set -Eeuo pipefail
response=$(curl --fail --silent --show-error --max-time 10 http://127.0.0.1:8080/health)
printf '%s' "$response" | /usr/local/bin/node -e 'let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{const v=JSON.parse(s);if(v.ok!==true)process.exit(1)})'
