#!/bin/sh
# Materialise the page and shared files exactly as live on 1 Dec 2026 (blob ids in expected/app_tree_8eaf160a.txt) into ./app (gitignored).
set -e; cd "$(dirname "$0")"
node tests/make_app.cjs
node tests/check_app_blobs.cjs
