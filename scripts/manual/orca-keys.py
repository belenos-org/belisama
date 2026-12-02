# SPDX-License-Identifier: CECILL-C
# Real key presses for scripts/manual/orca.sh: keeps a mutter RemoteDesktop session open (mutter
# ends a session when its creator's D-Bus connection closes) and injects the keyboard events read
# on stdin, one per line, answering "ok" after each:
#   code <evdev keycode> <1|0>    a physical key, through the compositor's keymap (AZERTY here)
#   wait <milliseconds>
# The events go through mutter like a physical keyboard's, so Orca sees them (its key echo and its
# own commands) and the browser composes dead keys with the layout's compose rules.
import sys
import time

from gi.repository import Gio, GLib

DEST = 'org.gnome.Mutter.RemoteDesktop'
SESSION = 'org.gnome.Mutter.RemoteDesktop.Session'
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)


def call(path, interface, method, args=None, signature=None):
    parameters = GLib.Variant(signature, args) if signature else None
    return bus.call_sync(DEST, path, interface, method, parameters, None,
                         Gio.DBusCallFlags.NONE, -1, None)


session = call('/org/gnome/Mutter/RemoteDesktop', DEST, 'CreateSession').unpack()[0]
call(session, SESSION, 'Start')
print('ready', session, flush=True)
for line in sys.stdin:
    parts = line.split()
    if not parts:
        continue
    if parts[0] == 'wait':
        time.sleep(int(parts[1]) / 1000)
    elif parts[0] == 'code':
        call(session, SESSION, 'NotifyKeyboardKeycode', (int(parts[1]), parts[2] == '1'), '(ub)')
    print('ok', flush=True)
call(session, SESSION, 'Stop')
