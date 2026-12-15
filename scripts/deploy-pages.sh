#!/usr/bin/env bash
# Build with the GitHub Pages base path and push dist/ to the gh-pages branch.
# Usage: scripts/deploy-pages.sh [base]   (default base: /<repo-name>/)
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE=$(git remote get-url origin)
# commit the deploy as this repo's identity (its noreply address), not the machine's global one
NAME=$(git config user.name); EMAIL=$(git config user.email)
BASE=${1:-/$(basename -s .git "$REMOTE")/}
npm test
BASE="$BASE" npm run build
touch dist/.nojekyll
cp dist/index.html dist/404.html
TMP=$(mktemp -d)
cp -R dist/. "$TMP"
cd "$TMP"
git init -q -b gh-pages
git add -A
git -c commit.gpgsign=false -c user.name="$NAME" -c user.email="$EMAIL" commit -qm "Deploy $(date -u +%Y-%m-%dT%H:%MZ)"
git push -f "$REMOTE" gh-pages
rm -rf "$TMP"
echo "Deployed with base $BASE"
