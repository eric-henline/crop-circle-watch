#!/bin/bash
# Publish what the cloud scan found. Run by .github/workflows/take-scan.yml on
# a clean checkout of master; not for use on the Mac.
#
# The scan pushes a branch claude/scan-YYYY-MM-DD and nothing else. This takes
# the branch over only if it changed data.js and scan_rejected_log.md alone and
# tools/check_scan.js agrees. Both checks come from master, never the branch.
# A refused scan moves to scan-rejected/... and the run fails, so GitHub emails.
set -u
cd "$(dirname "$0")/.." || exit 1
tmp="$(mktemp -d)"; bad=0; took=0
git fetch -q --prune origin '+refs/heads/claude/scan-*:refs/remotes/origin/claude/scan-*' || exit 1

refuse() {
  echo "REFUSED $1: $2"; bad=1
  git reset -q --hard
  git push -q origin "refs/remotes/origin/$1:refs/heads/scan-rejected/${1#claude/}-$(date +%s)" && git push -q origin ":refs/heads/$1"
}

for b in $(git for-each-ref --sort=refname --format='%(refname:lstrip=3)' 'refs/remotes/origin/claude/scan-*'); do
  ref="refs/remotes/origin/$b"
  base="$(git merge-base HEAD "$ref")" || { refuse "$b" "not based on master"; continue; }
  raw="$(git diff --raw --no-renames "$base" "$ref")"
  if [ -z "$raw" ]; then echo "$b: nothing in it"; git push -q origin ":refs/heads/$b"; continue; fi
  # Only an ordinary edit (M, mode 100644 before and after) of the two files.
  odd="$(echo "$raw" | grep -vE '^:100644 100644 [0-9a-f]+ [0-9a-f]+ M'$'\t''(data\.js|scan_rejected_log\.md)$')"
  [ -z "$odd" ] || { refuse "$b" "it changed something else: $odd"; continue; }
  git merge -q --squash "$ref" >/dev/null 2>&1 || { refuse "$b" "does not fit onto master"; continue; }
  git show HEAD:data.js > "$tmp/old.js"; git show HEAD:scan_rejected_log.md > "$tmp/old.md"
  why="$(node tools/check_scan.js "$tmp/old.js" data.js "$tmp/old.md" scan_rejected_log.md 2>&1)" || { refuse "$b" "$why"; continue; }
  node tools/build_feed.js || { refuse "$b" "could not build feed.xml"; continue; }
  git add data.js scan_rejected_log.md feed.xml
  git commit -q -m "Scan ${b#claude/scan-}" || { refuse "$b" "could not commit"; continue; }
  # Someone else pushed first: leave the branch, the next run tries again.
  git push -q origin HEAD:master || { echo "Could not push to master; will retry."; exit 1; }
  git push -q origin ":refs/heads/$b"
  echo "Published $b"; took=1
done
[ -n "${GITHUB_OUTPUT:-}" ] && echo "took=$took" >> "$GITHUB_OUTPUT"
[ "$took" = 1 ] || [ "$bad" = 1 ] || echo "No scan waiting."
exit $bad
