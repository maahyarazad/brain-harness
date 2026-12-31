#!/usr/bin/env bash
# Tests swap.sh in a temporary folder, with stand-ins for sudo, systemctl, apt-get, dpkg, curl and the server.
# Needs only bash:  bash deploy/swap.test.sh
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
failures=0

mkdir "$TMP/bin"
stand_in() { { echo '#!/usr/bin/env bash'; cat; } > "$TMP/bin/$1"; chmod +x "$TMP/bin/$1"; }
stand_in sudo <<<'exec "$@"'
stand_in dpkg <<<'[ -e "$BOX/packages/$2" ]'
stand_in apt-get <<'S'
echo "apt-get $*" >> "$BOX/log"
[ ! -e "$BOX/apt-broken" ] || exit 100
[ "$1" = install ] || exit 0
shift 2
for p in "$@"; do touch "$BOX/packages/$p"; done
S
stand_in systemctl <<'S'
echo "systemctl $*" >> "$BOX/log"
case $1 in
  stop) rm -f "$BOX/running" ;;
  restart) cat "$BOX/root/server/version" "$SWAP_UNIT" > "$BOX/running" ;;
esac
S
# The live port answers when the service runs a healthy version; the trial port when a trial runs
stand_in curl <<'S'
case "${*: -1}" in
  *:3000/health) [ -e "$BOX/running" ] && [ ! -e "$BOX/root/server/broken-live" ] ;;
  *:3001/health) [ -e "$BOX/trial" ] ;;
  *) exit 2 ;;
esac
S

# version <folder> <name> [broken-check|broken-trial|broken-live|crash-trial]
version() {
  mkdir -p "$BOX/root/$1"
  echo "$2" > "$BOX/root/$1/version"
  [ -z "${3:-}" ] || touch "$BOX/root/$1/$3"
  cat > "$BOX/root/$1/BrainHarness.Server" <<'S'
#!/usr/bin/env bash
if [ "${1:-}" = --check ]; then [ ! -e broken-check ]; exit; fi
echo "trial on $PORT in $(basename "$PWD")" >> "$BOX/log"
[ ! -e crash-trial ] || exit 3
trap 'rm -f "$BOX/trial"; exit 0' TERM
[ -e broken-trial ] || touch "$BOX/trial"
while true; do sleep 0.1; done
S
  chmod +x "$BOX/root/$1/BrainHarness.Server"
}

# A fresh instance for each case; "old" is running
box() {
  export BOX="$TMP/$1"
  export SWAP_ROOT="$BOX/root" SWAP_UNIT="$BOX/brain-harness.service" SWAP_WAIT=1
  mkdir -p "$BOX/packages" "$BOX/root/deploy"
  touch "$BOX/packages/ffmpeg" "$BOX/packages/libfftw3-single3" "$BOX/log"
  echo "new unit" > "$BOX/root/deploy/brain-harness.service"
  if [ "${2:-}" != empty ]; then
    version server old
    echo "old unit" > "$SWAP_UNIT"
    PATH="$TMP/bin:$PATH" systemctl restart
    : > "$BOX/log"
  fi
}

swap() { PATH="$TMP/bin:$PATH" bash "$HERE/swap.sh" "$@" > "$BOX/output" 2>&1; }

is() { # is <what> <expected> <actual>
  if [ "$2" = "$3" ]; then return; fi
  failures=$((failures + 1))
  printf 'FAILED %s: %s\n  expected: %s\n  actual:   %s\n' "$(basename "$BOX")" "$1" "$2" "$3"
  sed 's/^/  | /' "$BOX/output"
}
file() { cat "$BOX/$1" 2>/dev/null || echo none; }
running() { file running | paste -sd' '; }

box healthy
version server.next new
swap; is "exit code" 0 $?
is running "new new unit" "$(running)"
is "old folder kept" old "$(file root/server.prev/version)"
is "old unit kept" "old unit" "$(file brain-harness.service.prev)"
is "nothing installed" 0 "$(grep -c apt-get "$BOX/log")"
is "tried in its own folder first" "trial on 3001 in server.next" "$(head -1 "$BOX/log")"
is "trial ended" none "$(file trial)"

for problem in broken-check broken-trial crash-trial; do
  box $problem
  version server.next new $problem
  swap; is "exit code" 1 $?
  is running "old old unit" "$(running)"
  is "service not touched" 0 "$(grep -c systemctl "$BOX/log")"
  is "folder not touched" old "$(file root/server/version)"
done

box missing-packages
rm "$BOX/packages/libfftw3-single3"
version server.next new
swap; is "exit code" 0 $?
is "installs only what is missing" "apt-get install -y libfftw3-single3" "$(grep install "$BOX/log")"

box broken-install
rm "$BOX/packages/ffmpeg"; touch "$BOX/apt-broken"
version server.next new
swap; is "exit code is not 0" 1 $(($? != 0))
is running "old old unit" "$(running)"
is "service not touched" 0 "$(grep -c systemctl "$BOX/log")"

box unhealthy
version server.next new broken-live
swap; is "exit code" 1 $?
is running "old old unit" "$(running)"
is "unit file" "old unit" "$(file brain-harness.service)"
is "the failed one is kept to look at" new "$(file root/server.next/version)"
is "no server.prev left" none "$(file root/server.prev/version)"

box back
version server.next new
swap
swap --back; is "exit code" 0 $?
is running "old old unit" "$(running)"
swap --back; is "exit code, forward" 0 $?
is "forward again" "new new unit" "$(running)"

box back-without-old
swap --back; is "exit code" 1 $?
is running "old old unit" "$(running)"

box second-deploy
version server.next new; swap
version server.next newer; swap; is "exit code" 0 $?
is running "newer new unit" "$(running)"
is "server.prev is the one before" new "$(file root/server.prev/version)"

box first-deploy empty
mkdir "$BOX/root/server" # setup-ec2.sh makes it
version server.next new
swap; is "exit code" 0 $?
is running "new new unit" "$(running)"
is "no old version" none "$(file root/server.prev/version)"

box first-deploy-unhealthy empty
version server.next new broken-live
swap; is "exit code" 1 $?
is running "" "$(running | grep -v none)"

box nothing-uploaded
swap; is "exit code" 1 $?
is running "old old unit" "$(running)"

if [ $failures -gt 0 ]; then echo "$failures checks failed"; exit 1; fi
echo "swap.sh: all checks passed"
