#!/bin/sh
cd "$(dirname "$0")"
[ -f .env ] || { cp .env.example .env; echo "Fill in .env then run again"; exit 0; }
exec node server.js
