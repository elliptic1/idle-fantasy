# Source this to take the machine-wide test lock: suites from different worktrees run one at a time.
# Four at once put the 8-core Linux box at load 60 and each took over 30 minutes (Todd 2026-12-22).
# The lock is released when this shell and everything it started have exited. No flock (Mac): no queue.
if [ -z "${IF_TEST_LOCK_HELD:-}" ] && command -v flock >/dev/null; then
  exec 9>>/tmp/idle-fantasy-tests.lock
  if ! flock -n 9; then
    echo "tests: waiting for my turn; running now: $(cat /tmp/idle-fantasy-tests.lock)" >&2
    flock 9
  fi
  echo "$PWD (pid $$, since $(date +%T))" > /tmp/idle-fantasy-tests.lock
  export IF_TEST_LOCK_HELD=1
fi
