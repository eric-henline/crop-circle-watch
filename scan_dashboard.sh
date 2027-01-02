#!/bin/bash
# ============================================================
# Crop Circle Watch — daily scan runner (Mac-side)
#
# Called by launchd at 6:58 AM, 3 minutes after the existing 6:55 AM
# pmset wake (shared with the image-downloader job in ../images/).
# Runs Claude Code headless (`claude -p`) with full network access to
# search for, verify, and log new crop-circle formations into data.js,
# then commits (and pushes, if a remote is configured) the result.
# See dashboard_scan_prompt.md for the actual task instructions.
#
# Replaces the old Cowork-sandbox version of this scan, which could
# search the web but couldn't push (no network egress to github.com
# from that sandbox) — it just committed locally and left the 7:10 AM
# push job to catch up later. (Correction: that Cowork task was never
# disabled, and since 2026-12-04 it owns the research; this job defaults to
# push-only — see SCAN_MODE below.)
#
# Requires the `claude` CLI to be installed AND already authenticated
# on this Mac — run `claude login` once interactively first (or set
# ANTHROPIC_API_KEY, see the ~/.anthropic_key note below). This is the
# first piece of automation in this project that depends on Claude
# Code running unattended; the image-downloader job deliberately used
# plain Python instead, specifically to avoid this dependency. Treat
# this job as less proven until you've watched it succeed a few
# mornings in a row — check scan_log.txt / scan_errors.txt.
# ============================================================

export HOME="/Users/erichenline"
export PATH="/usr/local/bin:/opt/homebrew/bin:$HOME/.local/bin:$HOME/.claude/local/bin:/usr/bin:/bin"

# Do NOT load ~/.anthropic_key here. If that file sets ANTHROPIC_API_KEY to
# an exhausted or invalid key, it overrides the OAuth session from `claude login`
# and every run fails with "Credit balance is too low." The `claude` CLI
# already picks up OAuth credentials via the keychain from `claude login` —
# no explicit key is needed. If you ever need an explicit API key, set
# ANTHROPIC_API_KEY in the launchd plist's EnvironmentVariables block instead,
# not here where it silently clobbers the working OAuth session.
#
# if [ -f "$HOME/.anthropic_KEY" ]; then
#   source "$HOME/.anthropic_key"
# fi

# ---- Long-lived token (preferred) -------------------------------------------
# Created by `claude setup-token`; valid ~1 year. This exists because the
# interactive claude.ai OAuth session is not a credential a unattended job can
# rely on: its refresh chain broke on 2026-07-19 and never recovered on its own,
# and 8 consecutive 06:58 runs failed at authentication before anyone noticed.
#
# Read, not sourced — the file holds the bare token and nothing else, so a stray
# `export ANTHROPIC_API_KEY=` line in it can't silently clobber the session (the
# exact trap documented above). Absent or empty file: fall through to the
# keychain OAuth session, so this stays backward compatible.
TOKEN_FILE="$HOME/.claude-code-token"
if [ -r "$TOKEN_FILE" ]; then
  CLAUDE_CODE_OAUTH_TOKEN="$(tr -d ' \t\r\n' < "$TOKEN_FILE")"
  if [ -n "$CLAUDE_CODE_OAUTH_TOKEN" ]; then
    export CLAUDE_CODE_OAUTH_TOKEN
  else
    unset CLAUDE_CODE_OAUTH_TOKEN
  fi
fi

REPO_DIR="$HOME/Projects/crop-circles/dashboard"
PROMPT_FILE="$REPO_DIR/dashboard_scan_prompt.md"
LOG="$REPO_DIR/scan_log.txt"
ERRLOG="$REPO_DIR/scan_errors.txt"

# ---- Mode: push-only by default (since 2026-12-04) ---------------------------
# The Mac sleeps through most 06:58 runs (no 6:55 wake: the single pmset slot
# belongs to com.nightly.runner), so the full `claude -p` scan failed 4 days in
# 5 while the Cowork scheduled task scanned reliably every day but cannot push.
# So the jobs are split: Cowork does the research and commits locally; this job
# refreshes the Bluesky feed, commits social.js, and pushes whatever is waiting.
# That takes seconds, so it finishes inside a dark-wake slice.
#
# SCAN_MODE=full brings back the old end-to-end claude scan (set it in the
# launchd plist's EnvironmentVariables, or on the command line to run one by hand).
SCAN_MODE="${SCAN_MODE:-push}"

# Wall-clock cap on the whole headless run. Without this, a hung or looping
# `claude -p` call (waiting on something that never resolves, stuck in a
# retry loop, etc.) would block indefinitely and could still be running when
# tomorrow's 6:58 AM job fires. 15 minutes is generous for what this task
# normally takes (a handful of searches + a few fetches + a git commit).
TIMEOUT_SECONDS=900

echo "" >> "$LOG"
echo "=== Scan runner started: $(date) (mode: $SCAN_MODE) ===" >> "$LOG"

cd "$REPO_DIR" || { echo "ERROR: dashboard directory not found at $REPO_DIR" | tee -a "$LOG" "$ERRLOG" >/dev/null; exit 1; }

if [ "$SCAN_MODE" = "full" ]; then

if ! command -v claude &>/dev/null; then
  echo "ERROR: 'claude' CLI not found in PATH ($PATH)" | tee -a "$LOG" "$ERRLOG" >/dev/null
  exit 1
fi
echo "Using claude: $(command -v claude)" >> "$LOG"

# ---- Pre-flight: is authentication actually alive? --------------------------
# The 2026-07-19 outage burned 8 consecutive runs on calls that could only ever
# 401, and reported them as a generic "exit 1". This checks first, so a dead
# credential is named as such instead of being discovered from the stack trace.
#
# NB: do NOT gate on the token's expiresAt. The access token lives 8 hours and
# this job runs every 24, so at 06:58 it is *always* expired — the CLI is meant
# to silently refresh it. Gating on expiry would skip every single run. Only
# an explicit loggedIn:false means the session is genuinely unrecoverable.
#
# Fails OPEN by design: if `claude auth status` is missing, slow, or returns
# anything we can't parse, we run the scan anyway. A pre-flight check must
# never become a new reason the job doesn't happen.
preflight_auth() {
  # The setup-token / API-key path has no keychain session to inspect. Instead
  # warn on AGE: a setup-token is valid ~1 year, which unlike the OAuth refresh
  # chain is a deterministic expiry we can actually get ahead of. The token
  # file's mtime is its creation date — no extra state to keep in sync.
  if [ -n "$CLAUDE_CODE_OAUTH_TOKEN" ] || [ -n "$ANTHROPIC_API_KEY" ]; then
    echo "Pre-flight: explicit token in environment, skipping session check" >> "$LOG"
    if [ -f "$TOKEN_FILE" ]; then
      local age_days
      age_days=$(( ( $(date +%s) - $(stat -f %m "$TOKEN_FILE") ) / 86400 ))
      echo "Pre-flight: token is ${age_days}d old" >> "$LOG"
      # 335d ≈ 11 months: a month of mornings to act before it lapses.
      if [ "$age_days" -ge 335 ]; then
        "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: token expiring" \
          "Auth token is ${age_days}d old (~1y limit) — run: claude setup-token"
      fi
    fi
    return 0
  fi

  local status logged_in
  status="$(claude auth status 2>/dev/null)" || return 0
  logged_in="$(printf '%s' "$status" | python3 -c \
    'import sys,json
try: print(json.load(sys.stdin).get("loggedIn"))
except Exception: print("unknown")' 2>/dev/null)" || return 0

  if [ "$logged_in" = "False" ] || [ "$logged_in" = "false" ]; then
    echo "ERROR: not logged in — skipping run (would 401)" | tee -a "$LOG" "$ERRLOG" >/dev/null
    "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: scan skipped" \
      "Not logged in — run: claude login"
    return 1
  fi

  echo "Pre-flight: auth OK (loggedIn=$logged_in)" >> "$LOG"
  return 0
}

if ! preflight_auth; then
  echo "=== Scan runner finished: $(date) (exit 1, auth pre-flight) ===" >> "$LOG"
  exit 1
fi

if [ ! -f "$PROMPT_FILE" ]; then
  echo "ERROR: prompt file not found at $PROMPT_FILE" | tee -a "$LOG" "$ERRLOG" >/dev/null
  exit 1
fi
PROMPT="$(cat "$PROMPT_FILE")"
fi  # end full-mode checks

# macOS doesn't ship GNU `timeout` — Homebrew's coreutils installs it as
# `gtimeout` by default to avoid clashing with anything else named timeout.
# ---- Social feed refresh ----------------------------------------------------
# TODO item 5b. Pulls public Bluesky posts matching crop-circle terms and
# rewrites social.js, which the dashboard loads as window.SOCIAL_FEED. Runs
# BEFORE `claude -p` so the agent's Step 7 commit picks the file up in the same
# commit as data.js.
#
# Deliberately NOT fatal. This is a decorative widget hanging off a third-party
# API with no SLA; a Bluesky outage must never stop the actual formation scan,
# which is what this job exists for. fetch_social.py also declines to overwrite
# an existing social.js when a run returns nothing, so a bad morning leaves
# yesterday's chatter up rather than blanking the widget.
if [ -f "$REPO_DIR/fetch_social.py" ]; then
  if ! python3 "$REPO_DIR/fetch_social.py" >> "$LOG" 2>&1; then
    echo "WARNING: fetch_social.py failed; continuing with the existing social.js" >> "$LOG"
  fi
fi

# Use whichever is actually on PATH; if neither is, fall back to running
# without a cap rather than failing the job outright (the rest of this
# script's job is more important than the timeout being present).
TIMEOUT_BIN=""
if command -v timeout &>/dev/null; then
  TIMEOUT_BIN="timeout"
elif command -v gtimeout &>/dev/null; then
  TIMEOUT_BIN="gtimeout"
else
  [ "$SCAN_MODE" = "full" ] && echo "NOTE: no 'timeout'/'gtimeout' on PATH — using the built-in watchdog instead. 'brew install coreutils' would provide the sturdier GNU version." >> "$LOG"
fi

# ---- Hold the Mac awake for the duration of the run -------------------------
# pmset wakes the Mac at 6:55 AM, but a scheduled wake is not a promise to STAY
# awake — macOS starts its idle-sleep countdown immediately and a launchd job
# running quietly in the background does not reset it. This job can legitimately
# run for up to TIMEOUT_SECONDS (900s / 15 min) of mostly-network wait, which is
# far longer than any default idle-sleep timer, so the machine could and did
# sleep out from under it mid-run.
#
# `caffeinate` is the right tool rather than an Energy Saver change: it asserts
# the no-sleep power assertion ONLY for the lifetime of the process it wraps,
# and releases it the moment that process exits. Nothing about the Mac's normal
# sleep behaviour changes outside this window, which is the explicit project
# constraint (see CLAUDE.md — do not suggest "always on").
#
# Flags: -i no idle sleep, -m no disk sleep, -s no system sleep on AC power,
# -w <pid> is NOT used because wrapping the command directly ties the assertion
# to the child's lifetime automatically. Deliberately no -d: keeping the DISPLAY
# awake would light the screen at 7 AM for no reason.
#
# Falls back to running uncaffeinated if the binary is somehow missing, on the
# same principle as the timeout above — a guard must never be a new reason the
# job doesn't happen. caffeinate ships with macOS, so this should never fire.
CAFFEINATE_BIN=""
if command -v caffeinate &>/dev/null; then
  CAFFEINATE_BIN="caffeinate"
else
  echo "WARNING: 'caffeinate' not found — the Mac may sleep mid-run." >> "$LOG"
fi

# ---- Stale git lock sweep ---------------------------------------------------
# Twice now a 0-byte lock file left behind by a crashed process has silently
# blocked the scan's commit: .git/index.lock on 2026-07-27, .git/HEAD.lock on
# 2026-08-01. Both times the agent did the full morning's research and then
# could not save it, and both times it took a human noticing to recover.
#
# git itself never cleans these up — it cannot tell a crash leftover from a
# lock held by a git process running right now. This can, because it checks
# both conditions: nothing named git is running, and the lock is older than any
# plausible in-flight operation. Under those two facts the file is garbage.
#
# Fails OPEN: if the sweep cannot decide, it leaves the lock alone and lets the
# run proceed. A guard must never become a new reason the job doesn't happen.
# 10, not 30. The 2026-08-01 lock was created at 06:29 and the scan hit it just
# after 07:00 — about 31 minutes, which a 30-minute threshold would have caught
# only by luck, and a slightly earlier crash not at all. Ten minutes is still
# orders of magnitude longer than any real git operation on a repo this size,
# and `pgrep` above has already established no git process is running, which is
# the check actually doing the work; the age is only insurance against catching
# git between fork and exec.
# Sweeps EVERY *.lock under .git, not a hardcoded list. The first version of
# this named index.lock and HEAD.lock, which is what the two known incidents
# had left behind — and then the 2026-08-02 06:59 run was blocked by a THIRD
# kind, refs/heads/master.lock, which sailed straight past it. Git creates a
# lock beside whatever file it is about to rewrite (refs, packed-refs, config,
# objects/maintenance), so enumerating them by name will always be incomplete.
# The safety conditions below are what make this safe, not the file list.
LOCK_AGE_MINS=10
# A git process doing real work, not the editor's always-on file watcher
# (`git fsmonitor--daemon`, started by the Claude app and VS Code). With one of
# those alive a plain `pgrep -x git` is ALWAYS true, so the sweep never ran and
# a crash-left index.lock blocked the 2026-12-19 social.js commit.
git_busy() {
  ps -axo comm=,args= 2>/dev/null | awk '$1 ~ /(^|\/)git$/ && $0 !~ /fsmonitor--daemon/ {f=1} END{exit !f}'
}
if ! git_busy; then
  while IFS= read -r lock; do
    [ -n "$lock" ] || continue
    lock_age=$(( ( $(date +%s) - $(stat -f %m "$lock" 2>/dev/null || echo 0) ) / 60 ))
    rel="${lock#"$REPO_DIR"/.git/}"
    if [ "$lock_age" -ge "$LOCK_AGE_MINS" ]; then
      echo "Pre-flight: removing stale $rel (${lock_age}m old, no git process)" >> "$LOG"
      rm -f "$lock"
    else
      echo "Pre-flight: $rel is only ${lock_age}m old — leaving it alone" >> "$LOG"
    fi
  done < <(find "$REPO_DIR/.git" -name "*.lock" -type f 2>/dev/null)
elif find "$REPO_DIR/.git" -name "*.lock" -type f 2>/dev/null | grep -q .; then
  echo "Pre-flight: git is running — leaving its lock files alone" >> "$LOG"
fi

# ---- Push mode: save what the cloud scan wrote ------------------------------
# The cloud task edits data.js and scan_rejected_log.md but should not run git:
# its sandbox cannot delete the lock files git leaves, and on 2026-12-19 a run
# hung for good on a "delete files?" prompt because of one. So the commit is
# made here. Only when lastScan differs from the committed one, i.e. a scan
# really ran: edits someone is still making by hand are left alone. A data.js
# that does not parse is never committed.
if [ "$SCAN_MODE" != "full" ] && command -v node &>/dev/null; then
  last_scan() { sed -n 's/.*lastScan: *"\([^"]*\)".*/\1/p' | head -1; }
  SCAN_NEW="$(last_scan < data.js)"; SCAN_OLD="$(git show HEAD:data.js 2>/dev/null | last_scan)"
  if [ -n "$SCAN_NEW" ] && [ "$SCAN_NEW" != "$SCAN_OLD" ]; then
    if ! node --check data.js >> "$LOG" 2>&1; then
      echo "ERROR: data.js does not parse; the scan of $SCAN_NEW was not committed" | tee -a "$LOG" "$ERRLOG" >/dev/null
      "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: scan not saved" "data.js has a mistake in it, see scan_log.txt"
    elif git commit -q -m "Scan ${SCAN_NEW%%T*}" -- data.js scan_rejected_log.md >> "$LOG" 2>&1; then
      echo "Push mode: committed the scan of $SCAN_NEW" >> "$LOG"
    else
      echo "WARNING: could not commit the scan of $SCAN_NEW" >> "$LOG"
    fi
  fi
fi

# ---- Push mode: save the refreshed Bluesky feed -----------------------------
# Commit by pathspec, so nothing else a human has staged is swept in. The
# pre-commit hook allows social.js in unattended commits.
if [ "$SCAN_MODE" != "full" ] && ! git diff --quiet -- social.js 2>/dev/null; then
  if git commit -q -m "Social feed refresh $(date +%Y-%m-%d)" -- social.js >> "$LOG" 2>&1; then
    echo "Push mode: committed refreshed social.js" >> "$LOG"
  else
    echo "WARNING: could not commit social.js" >> "$LOG"
  fi
fi

# ---- Push mode: bring in the cloud scan from GitHub -------------------------
# The daily scan runs in the cloud and GitHub publishes it
# (.github/workflows/take-scan.yml), so master there is usually ahead of this
# Mac. Without this step the push below would be refused.
if [ "$SCAN_MODE" != "full" ] && ! "$REPO_DIR/sync_from_github.sh" >> "$LOG" 2>&1; then
  echo "ERROR: could not bring in GitHub's changes (see scan_log.txt)" | tee -a "$LOG" "$ERRLOG" >/dev/null
  "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: sync failed" "This Mac's copy and GitHub's do not fit together, see scan_log.txt"
fi

# ---- Push mode: rebuild the RSS/Atom feed from data.js ----------------------
# So a formation the Cowork task logged reaches feed readers the same morning.
# build_feed.js writes only when an entry changed, so most days this is a no-op.
# Committed only once hooks/pre-commit allows feed.xml in unattended commits
# (a one-line change the user makes; until then the hook would block it every
# morning, so the step skips rather than fail).
if [ "$SCAN_MODE" != "full" ] && command -v node &>/dev/null && [ -f "$REPO_DIR/tools/build_feed.js" ]; then
  if grep -q 'feed\\.xml' "$REPO_DIR/hooks/pre-commit" 2>/dev/null; then
    node "$REPO_DIR/tools/build_feed.js" >> "$LOG" 2>&1 || echo "WARNING: build_feed.js failed; feed.xml left as it was" >> "$LOG"
    if ! git diff --quiet -- feed.xml 2>/dev/null; then
      if git commit -q -m "Feed refresh $(date +%Y-%m-%d)" -- feed.xml >> "$LOG" 2>&1; then
        echo "Push mode: committed refreshed feed.xml" >> "$LOG"
      else
        echo "WARNING: could not commit feed.xml" >> "$LOG"
      fi
    fi
  elif ! node "$REPO_DIR/tools/build_feed.js" --check >/dev/null 2>&1; then
    echo "NOTE: feed.xml is behind data.js; allow feed.xml in hooks/pre-commit to auto-update it" >> "$LOG"
  fi
fi

# ---- Pre-flight: publish commits that are already waiting -------------------
# A second scanner (the Cowork scheduled task) commits here every day but
# cannot reach github.com, so its commits only go live when THIS job pushes.
# The push used to happen only at the end of a successful claude run, so on
# days the Mac sleeps through the run (Dec 1-4, 2026) nothing was published and
# the live site froze at Nov 30 while the local log kept moving. Pushing first
# takes seconds, before the Mac can drop back to sleep, and does not depend on
# claude succeeding. It pushes only what is already committed; the working tree
# is never touched. Low-speed limits make a dead network fail in ~30s instead
# of hanging the run. Failure is logged and the scan continues (fail open).
AHEAD="$(git rev-list --count '@{u}..HEAD' 2>/dev/null || echo 0)"
if [ "${AHEAD:-0}" -gt 0 ]; then
  if GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=30 \
       git push origin HEAD:master >> "$LOG" 2>&1; then
    echo "Pre-flight: pushed ${AHEAD} waiting commit(s)" >> "$LOG"
  else
    echo "WARNING: pre-flight push of ${AHEAD} waiting commit(s) failed; the scan will push again at the end (full mode only)" >> "$LOG"
  fi
fi

if [ "$SCAN_MODE" != "full" ]; then
  # Check the world, not the push's exit code: is anything still unpublished?
  LEFT="$(git rev-list --count '@{u}..HEAD' 2>/dev/null || echo 0)"
  if [ "${LEFT:-0}" -gt 0 ]; then
    echo "ERROR: ${LEFT} commit(s) still unpublished after push" | tee -a "$LOG" "$ERRLOG" >/dev/null
    "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: push failed" \
      "${LEFT} scan commit(s) not published — see scan_log.txt"
    PUSH_EXIT=1
  else
    [ "${AHEAD:-0}" -gt 0 ] || echo "Push mode: nothing waiting to publish" >> "$LOG"
    PUSH_EXIT=0
  fi

  # Push-only means this job no longer does the research, so its own success
  # says nothing about whether anyone is scanning. Check the world instead:
  # how old is the lastScan the Cowork task writes into data.js? Same 36h line
  # as the site's "Monitoring stalled" badge (app.js), so the alert and the
  # badge flip together. Fails open: an unreadable date is logged, not alerted.
  SCAN_AGE_H="$(python3 - "$REPO_DIR/data.js" <<'PY' 2>/dev/null
import re, sys, datetime as dt
m = re.search(r'lastScan:\s*"([^"]+)"', open(sys.argv[1]).read())
t = dt.datetime.fromisoformat(m.group(1))
print(int((dt.datetime.now(dt.timezone.utc) - t).total_seconds() // 3600))
PY
)"
  if [ -z "$SCAN_AGE_H" ]; then
    echo "WARNING: could not read lastScan from data.js" >> "$LOG"
  elif [ "$SCAN_AGE_H" -gt 36 ]; then
    echo "ERROR: last research scan was ${SCAN_AGE_H}h ago (Cowork task not running?)" | tee -a "$LOG" "$ERRLOG" >/dev/null
    "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: no scan in $(( SCAN_AGE_H / 24 ))d" \
      "Last research scan ${SCAN_AGE_H}h ago — is the Cowork task running?"
    PUSH_EXIT=1
  else
    echo "Push mode: last research scan ${SCAN_AGE_H}h ago" >> "$LOG"
  fi
  echo "=== Scan runner finished: $(date) (exit $PUSH_EXIT, push-only) ===" >> "$LOG"
  for f in "$LOG" "$ERRLOG"; do
    if [ -f "$f" ] && [ "$(wc -l < "$f")" -gt 2000 ]; then
      tail -n 2000 "$f" > "$f.tmp" && mv "$f.tmp" "$f"
    fi
  done
  exit $PUSH_EXIT
fi

# HEAD before the run. The agent commits on every run, including "no new
# formations" days, so a HEAD that has not moved afterwards means the day's work
# was not saved — see the verification block below.
HEAD_BEFORE="$(git rev-parse HEAD 2>/dev/null)"
# Wall-clock start, for reporting only. The watchdog's `sleep` counts AWAKE
# seconds — macOS stops that clock while the machine sleeps — so a "900s" cap
# can take hours of real time when the Mac keeps dropping back to sleep. The
# log should say which clock it means.
RUN_START_EPOCH="$(date +%s)"

# ${CAFFEINATE_BIN:+...} expands to the caffeinate call only when the binary was
# found, and to nothing at all when it wasn't — so the uncaffeinated fallback
# needs no separate branch. Unquoted on purpose: word-splitting the flags here
# is the intent.
if [ -n "$TIMEOUT_BIN" ]; then
  ${CAFFEINATE_BIN:+$CAFFEINATE_BIN -ims} "$TIMEOUT_BIN" "$TIMEOUT_SECONDS" claude -p "$PROMPT" \
    --allowedTools "Read,Edit,WebSearch,WebFetch,Bash(git add:*),Bash(git commit:*),Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(git remote get-url:*),Bash(git push:*),Bash(node --check:*),Bash(node check_duplicates.js:*)" \
    >> "$LOG" 2>&1
  EXIT_CODE=$?
else
  # Built-in watchdog. On 2026-09-10 this job hung inside `claude -p` and ran
  # for FOUR AND A HALF DAYS: neither `timeout` nor `gtimeout` was on launchd's
  # PATH, so the cap above silently did not apply, and launchd counts a job as
  # still running until its process exits — so nothing was scheduled after it.
  # A cap that depends on an optional Homebrew package is not a cap.
  #
  # Backgrounds the real work, sleeps in a second process, and whichever
  # finishes first kills the other. Exits 124 on timeout to match GNU timeout,
  # so the existing $EXIT_CODE handling below needs no special case.
  ${CAFFEINATE_BIN:+$CAFFEINATE_BIN -ims} claude -p "$PROMPT" \
    --allowedTools "Read,Edit,WebSearch,WebFetch,Bash(git add:*),Bash(git commit:*),Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(git remote get-url:*),Bash(git push:*),Bash(node --check:*),Bash(node check_duplicates.js:*)" \
    >> "$LOG" 2>&1 &
  WORK_PID=$!

  ( sleep "$TIMEOUT_SECONDS"; kill -0 "$WORK_PID" 2>/dev/null && kill -TERM "$WORK_PID" 2>/dev/null ) &
  WATCHDOG_PID=$!

  wait "$WORK_PID" 2>/dev/null
  EXIT_CODE=$?

  # If the watchdog is gone the work outlived it, i.e. it was the one killed.
  if kill -0 "$WATCHDOG_PID" 2>/dev/null; then
    kill -TERM "$WATCHDOG_PID" 2>/dev/null   # finished in time; retire the timer
  else
    EXIT_CODE=124
  fi
  wait "$WATCHDOG_PID" 2>/dev/null

  # SIGTERM alone does not always take `claude` down, and a survivor holds the
  # launchd job slot exactly as before. Escalate to the whole process group.
  if [ "$EXIT_CODE" -eq 124 ]; then
    sleep 5
    kill -0 "$WORK_PID" 2>/dev/null && kill -KILL "$WORK_PID" 2>/dev/null
    pkill -KILL -P "$WORK_PID" 2>/dev/null
  fi
fi

TIMED_OUT_AFTER_COMMIT=0
if [ $EXIT_CODE -eq 124 ]; then
  WALL_MIN=$(( ( $(date +%s) - RUN_START_EPOCH ) / 60 ))
  echo "ERROR: scan killed after ${TIMEOUT_SECONDS}s of awake time (${WALL_MIN} min wall clock)" >> "$LOG"

  # A timeout is not the same as a failed scan. Through late September the Mac
  # kept falling back asleep ~90s into each run, so the agent advanced in short
  # dark-wake slices: it usually COMMITTED AND PUSHED within the first hour, then
  # lingered finishing its summary until the awake-time cap killed it hours
  # later. Every one of those runs fired "scan failed" — five false alarms in
  # seven days, for runs whose results were already live. An alert that fires on
  # success teaches the reader to dismiss it, so check the world (did HEAD
  # move?) exactly as the exit-0 path below does.
  if [ -n "$HEAD_BEFORE" ] && [ "$(git rev-parse HEAD 2>/dev/null)" != "$HEAD_BEFORE" ]; then
    echo "Post-flight: commit landed before the timeout — $HEAD_BEFORE -> $(git rev-parse HEAD 2>/dev/null). Treating as a successful scan." >> "$LOG"
    TIMED_OUT_AFTER_COMMIT=1
    EXIT_CODE=0
  fi
fi

# ---- Did the work actually get saved? ---------------------------------------
# `claude -p` exits 0 when the AGENT finished its turn — not when the agent's
# work landed. On 2026-08-01 the scan researched the whole morning, staged
# data.js / scan_rejected_log.md / social.js, hit a stale HEAD.lock on the
# commit, wrote "Commit: FAILED — manual fix required" into its own transcript,
# and this script recorded `exit 0`. No notification fired. The day's result sat
# unsaved in the working tree until a human happened to look.
#
# The lesson generalises past this job: an exit code reported by the process
# being monitored cannot tell you the process achieved anything. It needs an
# independent check of the world. Here that check is HEAD — the agent commits on
# every run, including days it finds nothing, so a HEAD that has not moved means
# the run produced no saved result.
#
# Fails OPEN in the sense that matters: if HEAD_BEFORE could not be read, the
# check is skipped rather than guessed at.
if [ $EXIT_CODE -eq 0 ] && [ -n "$HEAD_BEFORE" ] && [ "$TIMED_OUT_AFTER_COMMIT" -eq 0 ]; then
  HEAD_AFTER="$(git rev-parse HEAD 2>/dev/null)"
  if [ "$HEAD_AFTER" = "$HEAD_BEFORE" ]; then
    echo "ERROR: scan reported success but HEAD did not move — nothing was committed" >> "$LOG"
    {
      echo ""
      echo "=== Scan committed nothing: $(date) ==="
      echo "claude -p exited 0 but HEAD is still $HEAD_BEFORE."
      echo "Working tree state:"
      git status --porcelain
      echo "Last 40 lines of this run:"
      tail -n 40 "$LOG"
    } >> "$ERRLOG"
    "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: scan saved nothing" \
      "Scan ran but committed nothing — check scan_errors.txt"
    # A flag, not EXIT_CODE=1: the generic failure block below keys off
    # EXIT_CODE, and setting it here would make this failure get logged and
    # notified twice, the second time with a vaguer message. The flag is folded
    # back into the exit status at the end of the script.
    COMMIT_MISSING=1
  else
    echo "Post-flight: commit verified — $HEAD_BEFORE -> $HEAD_AFTER" >> "$LOG"
  fi
fi

# scan_errors.txt is meant to be the thing worth checking when something's
# wrong, without combing the full (noisy, normal-by-default) scan_log.txt.
# A non-zero exit means the run itself failed (not "found nothing today",
# which is exit 0) — copy the tail of this run's log into the error log so
# it's actually populated, instead of a file the docs promise but nothing
# ever writes to.
if [ $EXIT_CODE -ne 0 ]; then
  {
    echo ""
    echo "=== Scan failed: $(date) (exit $EXIT_CODE) ==="
    tail -n 100 "$LOG"
  } >> "$ERRLOG"

  # Surface the failure immediately as a native macOS notification, instead
  # of relying on someone eventually reading scan_log.txt. This is the fix
  # for the OAuth-expiry incident: the scan silently failed at
  # authentication for days before anyone noticed, because a failure that
  # happens before the script can even touch data.js never shows up as the
  # dashboard's own amber "flagged/error" indicator — that only works once
  # the scan gets far enough to write DASHBOARD_META.lastScanStatus. A
  # wrapper-level notification is the only place this class of failure can
  # be caught. Pattern-match the tail for the known failure modes so the
  # alert says what to *do*, not just that something broke.
  TAIL_TEXT="$(tail -n 30 "$LOG")"
  if echo "$TAIL_TEXT" | grep -qi "OAuth access token has expired\|Not logged in"; then
    REASON="Auth expired — run: claude login"
  elif echo "$TAIL_TEXT" | grep -qi "credit balance is too low"; then
    REASON="Anthropic credit balance too low — check billing"
  elif echo "$TAIL_TEXT" | grep -qi "Invalid authentication credentials"; then
    REASON="Invalid credentials — check claude login / ANTHROPIC_API_KEY"
  elif [ "$EXIT_CODE" -eq 124 ]; then
    REASON="Timed out with nothing committed (${TIMEOUT_SECONDS}s awake, ${WALL_MIN:-?} min wall) — was the Mac asleep?"
  elif echo "$TAIL_TEXT" | grep -qi "'claude' CLI not found"; then
    REASON="claude CLI missing from PATH"
  else
    REASON="Exit code $EXIT_CODE — see scan_errors.txt"
  fi
  "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: scan failed" "$REASON"
fi

# ---- Duplicate gate ---------------------------------------------------------
# Aggregators file the same formation under different names — Crop Circle
# Connector's "Wanborough Plain" was Temporary Temples' "Fox Hill", and both
# went live as two separate cards for the same circle. The scan prompt tells the
# agent to run this check itself before committing (Step 4), but a prompt is not
# an enforcement mechanism, and this job runs at 06:58 with nobody watching.
# Re-run it here on the committed result: too late to block the push the agent
# already made, but it turns a silent duplicate into a notification the same
# morning instead of something spotted weeks later by eye.
if command -v node &>/dev/null && [ -f "$REPO_DIR/check_duplicates.js" ]; then
  DUPE_OUT="$(cd "$REPO_DIR" && node check_duplicates.js 2>&1)"
  if [ $? -ne 0 ]; then
    {
      echo ""
      echo "=== Duplicate formations detected after scan: $(date) ==="
      echo "$DUPE_OUT"
    } | tee -a "$ERRLOG" >> "$LOG"
    "$REPO_DIR/notify_failure.sh" "Crop Circle Watch: duplicate formation" \
      "Same circle logged twice — see scan_errors.txt, then merge with aliases"
  else
    echo "$DUPE_OUT" >> "$LOG"
  fi
fi

# "The agent finished" and "the run produced a result" are different facts, and
# the exit status should reflect the second one.
if [ "$COMMIT_MISSING" = "1" ] && [ $EXIT_CODE -eq 0 ]; then
  EXIT_CODE=1
fi

echo "=== Scan runner finished: $(date) (exit $EXIT_CODE) ===" >> "$LOG"

# Both logs are append-only and nothing ever trimmed them — a repeating failure
# (the OAuth expiry ran for a week) dumps 100 lines into scan_errors.txt every
# morning, which is how it reached 178 KB. Keep the newest 2000 lines of each.
for f in "$LOG" "$ERRLOG"; do
  if [ -f "$f" ] && [ "$(wc -l < "$f")" -gt 2000 ]; then
    tail -n 2000 "$f" > "$f.tmp" && mv "$f.tmp" "$f"
  fi
done

exit $EXIT_CODE
