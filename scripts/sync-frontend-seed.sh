#!/usr/bin/env bash
# Refresh the vendored frontend seed after the frontend changes.
# usage: scripts/sync-frontend-seed.sh <path-to-frontend>/src
set -euo pipefail
SRC="${1:?path to the frontend src folder}"
cp "$SRC/services/mock/seed.ts" prisma/frontend/seed.ts
cp "$SRC"/types/*.ts prisma/frontend/types/
# The only edits: two import paths (the '@/' alias does not exist here).
sed -i "s#from '@/utils/constants'#from './constants'#; s#from '@/types'#from './types'#" prisma/frontend/seed.ts
echo "Synced. Re-run: npm run seed"
