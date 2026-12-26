#!/usr/bin/env bash
# Rewrites history in the CURRENT clone: redacts Meko account identity in docs/meko-probe.json and
# replaces personal author/committer emails with the GitHub noreply address. Does NOT push.
# Rehearse in a throwaway clone first:  bash scripts/release/scrub-history.sh --verify
set -euo pipefail
NOREPLY="79058390+DaCameraGirl@users.noreply.github.com"
export FILTER_BRANCH_SQUELCH_WARNING=1
git filter-branch -f \
  --tree-filter 'if [ -f docs/meko-probe.json ]; then sed -E -i "s/(\"[a-z_]*(email|owner_name|user_id|user_name)[a-z_]*\"[[:space:]]*:[[:space:]]*)\"[^\"]*\"/\1\"[redacted]\"/g" docs/meko-probe.json; fi' \
  --env-filter "export GIT_AUTHOR_EMAIL='$NOREPLY'; export GIT_COMMITTER_EMAIL='$NOREPLY'" \
  --tag-name-filter cat -- --all
rm -rf .git/refs/original
git reflog expire --expire=now --all
git gc -q --prune=now
if [ "${1:-}" = "--verify" ]; then
  if git log --all -p | grep -qE '[A-Za-z0-9._%+-]+@gmail\.com'; then echo "FAIL: gmail address still in history"; exit 1; fi
  echo "emails in history: $(git log --all --format='%ae %ce' | tr ' ' '\n' | sort -u | tr '\n' ' ')"
  echo "commits: $(git rev-list --all --count)  tags: $(git tag | tr '\n' ' ')"
  for f in README.md AGENTS.md docs/SUBMISSION.md docs/HACKEREARTH-ANSWERS.md docs/ARCHITECTURE.md src/context/mekoStore.ts docs/video/santaops-demo.mp4 benchmarks/results.json; do
    git cat-file -e HEAD:"$f" 2>/dev/null && echo "present: $f" || { echo "MISSING: $f"; exit 1; }
  done
  echo "REHEARSAL PASSED"
fi
