#!/usr/bin/env bash
# Puts an uploaded server in place of the running one, and puts the old one back if the new one does not work.
# Runs on the instance. The "Deploy server" workflow uploads it with the unit file to /var/www/brain-harness/deploy/,
# and the new server to /var/www/brain-harness/server.next/.
#
#   swap.sh          check server.next, try it on port 3001, then switch to it
#   swap.sh --back   switch to the version before (again: forward again)
#
# Until "Switching", nothing that runs is changed. The old version stays as server.prev, its unit file as *.prev.
set -euo pipefail

ROOT=${SWAP_ROOT:-/var/www/brain-harness}
UNIT=${SWAP_UNIT:-/etc/systemd/system/brain-harness.service}
WAIT=${SWAP_WAIT:-30} # seconds for /health to answer
PORT_LIVE=3000
PORT_TRIAL=3001
PROGRAM=BrainHarness.Server
trial=""
switching=""

say() { echo "==> $*" || true; }

fail() {
  echo "::error::$*" >&2 || true
  exit 1
}

healthy() { curl -fsS --max-time 2 "http://127.0.0.1:$1/health" >/dev/null 2>&1; }

# wait_healthy <port> [process id that must stay alive]
wait_healthy() {
  local end=$((SECONDS + WAIT))
  while true; do
    if [ -n "${2:-}" ] && ! kill -0 "$2" 2>/dev/null; then return 1; fi
    if healthy "$1"; then return 0; fi
    if [ "$SECONDS" -ge "$end" ]; then return 1; fi
    sleep 0.5
  done
}

start_service() {
  sudo systemctl daemon-reload
  sudo systemctl enable brain-harness
  sudo systemctl restart brain-harness
}

# The old folder and unit file in place again. The version that failed goes back to server.next, to look at.
put_back() {
  sudo systemctl stop brain-harness || true
  if [ -e server.prev ]; then
    rm -rf server.next
    if [ -e server ]; then mv server server.next; fi
    mv server.prev server
  fi
  if [ -e "$UNIT.prev" ]; then sudo mv -f "$UNIT.prev" "$UNIT"; fi
  start_service
  wait_healthy $PORT_LIVE
}

# Also runs when the connection is lost or a command fails in the middle of the switch.
on_exit() {
  local code=$?
  trap - EXIT
  if [ -n "$trial" ]; then kill -KILL "$trial" 2>/dev/null || true; fi
  if [ -n "$switching" ]; then
    set +e
    code=1
    if [ "$switching" = first ]; then
      sudo systemctl stop brain-harness
      echo "::error::The new server did not answer. There is no version before it to go back to." >&2
    elif put_back; then
      echo "::error::The new server did not answer. The version before it runs again." >&2
    else
      echo "::error::The new server did not answer, and the version before it does not answer either." >&2
    fi
  fi
  exit "$code"
}

go_back_by_hand() {
  [ -e server.prev ] || fail "There is no server.prev to go back to."
  [ -e "$UNIT.prev" ] || fail "There is no $UNIT.prev to go back to."
  say "Exchanging server and server.prev"
  sudo systemctl stop brain-harness
  mv server server.swap
  mv server.prev server
  mv server.swap server.prev
  sudo mv -f "$UNIT" "$UNIT.swap"
  sudo mv -f "$UNIT.prev" "$UNIT"
  sudo mv -f "$UNIT.swap" "$UNIT.prev"
  start_service
  wait_healthy $PORT_LIVE || fail "This version does not answer. Run swap.sh --back again for the other one."
  say "The version before is running."
}

install_missing() {
  local missing=() package
  for package in libfftw3-single3 ffmpeg; do
    dpkg -s "$package" >/dev/null 2>&1 || missing+=("$package")
  done
  if [ ${#missing[@]} -gt 0 ]; then
    say "Installing ${missing[*]}"
    sudo apt-get update
    sudo apt-get install -y "${missing[@]}"
  fi
}

try_next() {
  say "Checking the new server"
  (cd server.next && "./$PROGRAM" --check) || fail "The new server's check failed. Nothing was changed."

  say "Trying it on port $PORT_TRIAL"
  if healthy $PORT_TRIAL; then fail "Something answers on port $PORT_TRIAL already. Nothing was changed."; fi
  cd server.next
  PORT=$PORT_TRIAL "./$PROGRAM" &
  trial=$!
  cd ..
  wait_healthy $PORT_TRIAL "$trial" || fail "The new server did not answer on port $PORT_TRIAL. Nothing was changed."
  kill -TERM "$trial"
  for _ in $(seq 20); do
    if ! kill -0 "$trial" 2>/dev/null; then
      trial=""
      return
    fi
    sleep 0.5
  done
  fail "The new server does not end when asked to. Nothing was changed."
}

switch() {
  local old=first
  if [ -e server ] && [ -n "$(ls -A server)" ]; then old=yes; fi
  rm -rf server.prev
  sudo rm -f "$UNIT.prev"

  say "Switching"
  switching=$old
  if [ $old = yes ] && [ -e "$UNIT" ]; then sudo cp "$UNIT" "$UNIT.prev"; fi
  sudo systemctl stop brain-harness 2>/dev/null || true
  if [ $old = yes ]; then mv server server.prev; else rm -rf server; fi
  mv server.next server
  sudo cp deploy/brain-harness.service "$UNIT"
  start_service
  wait_healthy $PORT_LIVE || exit 1
  switching=""
  say "The new server is running."
}

cd "$ROOT"
trap on_exit EXIT
trap 'exit 1' HUP INT TERM
trap '' PIPE # a lost connection must not stop the way back

if [ "${1:-}" = --back ]; then
  go_back_by_hand
else
  [ -x "server.next/$PROGRAM" ] || fail "There is no server.next/$PROGRAM."
  [ -f deploy/brain-harness.service ] || fail "There is no deploy/brain-harness.service."
  install_missing
  try_next
  switch
fi
