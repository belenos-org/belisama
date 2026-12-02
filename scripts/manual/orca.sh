#!/bin/sh
# SPDX-License-Identifier: CECILL-C
#
# What Orca says on the demo, without a screen, a sound card or the network (manual checks MC-1 to
# MC-5, screen-reader parts; see docs/reports/manual-checks.md). Not a gate: it needs the host's
# Orca, mutter, Chromium and AT-SPI (written on Fedora 44: Orca 50.3, Chromium 157), and Bun.
#
#   scripts/ci-local.sh demo && scripts/manual/orca.sh     # transcript in dist/orca/transcript.txt
#
# Everything runs in a new user and network namespace (no network, loopback only) and on private
# D-Bus buses: a session bus without service files, so no portal or daemon of the person's desktop
# is started or touched; the accessibility bus of at-spi-bus-launcher; mutter as a headless Wayland
# compositor with one virtual monitor, so that Chromium has a real, active window; Orca with its
# settings in a keyfile under dist/orca/ (no say-all on load). Orca's speech goes to a
# speech-dispatcher that has no audio server in its runtime directory: nothing is heard, and Orca's
# debug log records each "SPEECH OUTPUT". scripts/manual/orca-drive.ts presses keys over the Chrome
# DevTools Protocol; scripts/manual/orca-transcript.ts merges its steps with the speech.
set -eu
ROOT=$(cd "$(dirname -- "$0")/../.." && pwd)
OUT="$ROOT/dist/orca"

if [ "${1:-}" != inside ]; then
  [ -f "$ROOT/dist/demo/index.html" ] || { echo "orca: no dist/demo: run scripts/ci-local.sh demo" >&2; exit 1; }
  for tool in orca mutter chromium-browser /usr/libexec/at-spi-bus-launcher /usr/libexec/at-spi2-registryd dbus-run-session unshare bun python3; do
    command -v "$tool" >/dev/null || { echo "orca: $tool is missing" >&2; exit 1; }
  done
  rm -rf "$OUT" && mkdir -p "$OUT"
  cat >"$OUT/session.conf" <<EOF
<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig>
  <type>session</type>
  <listen>unix:tmpdir=$OUT</listen>
  <policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy>
</busconfig>
EOF
  timeout 600 unshare --user --map-current-user --net --keep-caps \
    dbus-run-session --config-file="$OUT/session.conf" -- "$0" inside >"$OUT/run.log" 2>&1 || {
    echo "orca: the run failed; see $OUT/run.log" >&2
    exit 1
  }
  DO_NOT_TRACK=1 bun "$ROOT/scripts/manual/orca-transcript.ts" "$OUT/drive.log" "$OUT/orca.log" >"$OUT/transcript.txt"
  echo "orca: $(grep -c ' said ' "$OUT/transcript.txt") utterances in $OUT/transcript.txt"
  exit 0
fi

# Inside the namespaces.
ip link set lo up
unset WAYLAND_DISPLAY DISPLAY
export XDG_RUNTIME_DIR="$OUT/runtime" XDG_CONFIG_HOME="$OUT/config" XDG_DATA_HOME="$OUT/data" \
  XDG_CACHE_HOME="$OUT/cache" GTK_USE_PORTAL=0 GSETTINGS_BACKEND=keyfile DO_NOT_TRACK=1
mkdir -p "$XDG_RUNTIME_DIR" "$XDG_CONFIG_HOME/glib-2.0/settings" && chmod 700 "$XDG_RUNTIME_DIR"
printf '[org/gnome/orca/default/document]\nsay-all-on-load=false\n' >"$XDG_CONFIG_HOME/glib-2.0/settings/keyfile"

/usr/libexec/at-spi-bus-launcher --launch-immediately --a11y=1 >"$OUT/at-spi.log" 2>&1 &
sleep 1
address=$(gdbus call --session --dest org.a11y.Bus --object-path /org/a11y/bus --method org.a11y.Bus.GetAddress |
  sed "s/^('//;s/',)\$//")
# The registry is started by hand: its D-Bus activation goes through systemd, absent here.
AT_SPI_BUS_ADDRESS=$address /usr/libexec/at-spi2-registryd --use-gnome-session=false >>"$OUT/at-spi.log" 2>&1 &
python3 -m http.server 8000 --bind 127.0.0.1 --directory "$ROOT/dist/demo" >"$OUT/http.log" 2>&1 &
mutter --headless --wayland --no-x11 --virtual-monitor 1280x800 --wayland-display=belisama-0 >"$OUT/mutter.log" 2>&1 &
sleep 3
export WAYLAND_DISPLAY=belisama-0
orca --replace --debug-file="$OUT/orca.log" >"$OUT/orca.out" 2>&1 &
orca_pid=$!
sleep 4
chromium-browser --ozone-platform=wayland --window-size=1280,800 --force-renderer-accessibility \
  --user-data-dir="$OUT/profile" --no-first-run --disable-background-networking --disable-component-update \
  --disable-sync --disable-default-apps --remote-debugging-port=9222 http://127.0.0.1:8000/ >"$OUT/chromium.log" 2>&1 &
sleep 6
bun "$ROOT/scripts/manual/orca-drive.ts" >"$OUT/drive.log" 2>&1 || echo "orca: the drive failed" >&2
sleep 4
# SIGINT lets Orca shut down and flush its debug log; SIGTERM would lose its last seconds.
kill -INT "$orca_pid"
sleep 3
kill $(jobs -p) 2>/dev/null || true
