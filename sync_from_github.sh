#!/bin/bash
# Bring in what the cloud scan published on GitHub, before this Mac pushes.
# Used by scan_dashboard.sh and ../publish_site.sh. Never touches unsaved edits:
# git refuses the merge if it would, and a merge that clashes is undone.
# Exit 0 = up to date (or GitHub not reachable), 1 = needs a look.
cd "$(dirname "$0")" || exit 1
[ "$(git branch --show-current)" = master ] || { echo "Sync: not on master, skipped"; exit 1; }
GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=30 git fetch -q origin master \
  || { echo "Sync: GitHub not reachable, skipped"; exit 0; }
n="$(git rev-list --count HEAD..origin/master)"
[ "$n" -gt 0 ] || { echo "Sync: nothing new on GitHub"; exit 0; }
if git merge -q --no-edit origin/master; then echo "Sync: brought in $n commit(s) from GitHub"; exit 0; fi
git merge --abort 2>/dev/null
echo "Sync: could not combine GitHub's $n commit(s) with this Mac's copy; nothing was changed"
exit 1
