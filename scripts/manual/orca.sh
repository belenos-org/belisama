#!/bin/sh
# SPDX-License-Identifier: CECILL-C
#
# What Orca says on the demo, without a screen, a sound card or the network (manual checks MC-1 to
# MC-5, screen-reader parts; see docs/reports/manual-checks.md). Not a gate: it needs the host's
# Orca, mutter, AT-SPI, Chromium or Firefox (written on Fedora 44: Orca 50.3, Chromium 157,
# Firefox 160), python3 with GObject introspection, and Bun.
#
#   scripts/ci-local.sh demo && scripts/manual/orca.sh chromium   # dist/orca/chromium/transcript.txt
#   scripts/manual/orca.sh firefox                                # dist/orca/firefox/transcript.txt
#   scripts/manual/orca.sh chromium blocks     # block mode and its actions menu (M6 lot 2), in
#                                              # dist/orca/chromium-blocks/transcript.txt
#
# Everything runs in a new user and network namespace (no network, loopback only) and on private
# D-Bus buses: a session bus without service files, so no portal or daemon of the person's desktop
# is started or touched; the accessibility bus of at-spi-bus-launcher; mutter as a headless Wayland
# compositor with one virtual monitor and a French AZERTY keymap, so that the browser has a real,
# active window; Orca with its
# settings in a keyfile under dist/orca/ (no say-all on load). Orca's speech goes to a
# speech-dispatcher that has no audio server in its runtime directory: nothing is heard, and Orca's
# debug log records each "SPEECH OUTPUT". scripts/manual/orca-drive.ts presses real keys through
# mutter's RemoteDesktop interface (scripts/manual/orca-keys.py), as a physical keyboard would, so
# that Orca hears them and the browser composes dead keys; with Chromium it also reads the page and
# takes screenshots over the Chrome DevTools Protocol, never acting through it.
# scripts/manual/orca-transcript.ts merges its steps with the speech.
set -eu
ROOT=$(cd "$(dirname -- "$0")/../.." && pwd)

if [ "${1:-}" != inside ]; then
  BROWSER=${1:-chromium} SCENARIO=${2:-editor}
  case $BROWSER in
  chromium) browser_tool=chromium-browser ;;
  firefox) browser_tool=firefox ;;
  *) echo "usage: $0 [chromium|firefox] [editor|blocks]" >&2; exit 2 ;;
  esac
  case $SCENARIO in
  editor) OUT="$ROOT/dist/orca/$BROWSER" ;;
  blocks) OUT="$ROOT/dist/orca/$BROWSER-blocks" ;;
  *) echo "usage: $0 [chromium|firefox] [editor|blocks]" >&2; exit 2 ;;
  esac
  [ -f "$ROOT/dist/demo/index.html" ] || { echo "orca: no dist/demo: run scripts/ci-local.sh demo" >&2; exit 1; }
  for tool in orca mutter "$browser_tool" setpriv /usr/libexec/at-spi-bus-launcher /usr/libexec/at-spi2-registryd dbus-run-session unshare bun python3; do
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
    dbus-run-session --config-file="$OUT/session.conf" -- "$0" inside "$BROWSER" "$OUT" "$SCENARIO" >"$OUT/run.log" 2>&1 || {
    echo "orca: the run failed; see $OUT/run.log" >&2
    exit 1
  }
  DO_NOT_TRACK=1 bun "$ROOT/scripts/manual/orca-transcript.ts" "$OUT/drive.log" "$OUT/orca.log" >"$OUT/transcript.txt"
  echo "orca: $(grep -c ' said ' "$OUT/transcript.txt") utterances in $OUT/transcript.txt"
  exit 0
fi

# Inside the namespaces.
BROWSER=$2 OUT=$3 SCENARIO=$4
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
XKB_DEFAULT_LAYOUT=fr mutter --headless --wayland --no-x11 --virtual-monitor 1280x800 --wayland-display=belisama-0 >"$OUT/mutter.log" 2>&1 &
sleep 3
export WAYLAND_DISPLAY=belisama-0
orca --replace --debug-file="$OUT/orca.log" >"$OUT/orca.out" 2>&1 &
orca_pid=$!
sleep 4
if [ "$BROWSER" = chromium ]; then
  chromium-browser --ozone-platform=wayland --window-size=1280,800 --force-renderer-accessibility \
    --user-data-dir="$OUT/profile" --no-first-run --disable-background-networking --disable-component-update \
    --disable-sync --disable-default-apps --remote-debugging-port=9222 http://127.0.0.1:8000/ >"$OUT/browser.log" 2>&1 &
  sleep 6
else
  mkdir -p "$OUT/profile"
  # No updates, telemetry, studies, first-run pages or default-browser question.
  for pref in 'app.update.enabled", false' 'app.update.auto", false' \
    'toolkit.telemetry.enabled", false' 'datareporting.healthreport.uploadEnabled", false' \
    'datareporting.policy.dataSubmissionEnabled", false' 'app.shield.optoutstudies.enabled", false' \
    'browser.shell.checkDefaultBrowser", false' 'browser.aboutwelcome.enabled", false' \
    'browser.startup.homepage_override.mstone", "ignore"' 'startup.homepage_welcome_url", ""' \
    'trailhead.firstrun.didSeeAboutWelcome", true' 'browser.newtabpage.enabled", false' \
    'network.captive-portal-service.enabled", false' 'network.connectivity-service.enabled", false' \
    'extensions.update.enabled", false' 'browser.safebrowsing.malware.enabled", false' \
    'browser.safebrowsing.phishing.enabled", false' 'browser.translations.enable", false'; do
    printf 'user_pref("%s);\n' "$pref"
  done >"$OUT/profile/user.js"
  # Without the capabilities kept for `ip link`: GTK's image loaders sandbox themselves with bwrap,
  # which refuses to run with capabilities it did not get from a setuid bit.
  MOZ_ENABLE_WAYLAND=1 setpriv --inh-caps=-all --ambient-caps=-all firefox --no-remote --profile "$OUT/profile" --width 1280 --height 800 \
    http://127.0.0.1:8000/ >"$OUT/browser.log" 2>&1 &
  sleep 8
fi
bun "$ROOT/scripts/manual/orca-drive.ts" "$BROWSER" "$OUT" "$SCENARIO" >"$OUT/drive.log" 2>&1 || echo "orca: the drive failed" >&2
sleep 4
# SIGINT lets Orca shut down and flush its debug log; SIGTERM would lose its last seconds.
kill -INT "$orca_pid"
sleep 3
kill $(jobs -p) 2>/dev/null || true
