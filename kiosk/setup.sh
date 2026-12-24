#!/bin/sh
# Sets up a frame plugged in over USB with ADB on. See README.md.
set -e
cd "$(dirname "$0")"
PKG=app.baderech.frame

# Quoted for the device's shell too.
quote() { printf "'%s'" "$(printf %s "$1" | sed "s/'/'\\\\''/g")"; }
send() {
  cmd="am broadcast -n $PKG/.Setup -a $PKG.SET"
  while [ $# -gt 1 ]; do cmd="$cmd --es $1 $(quote "$2")"; shift 2; done
  adb shell "$cmd" >/dev/null
}

case "$1" in
  install)
    ./build.sh
    adb install -r -t build/frame.apk
    adb shell dumpsys device_policy | grep -q "$PKG/.Admin" || adb shell dpm set-device-owner "$PKG/.Admin"
    ;;
  wifi) send ssid "$2" password "$3" ;;
  url) send url "$2" ;;
  flip)
    send flip "$2"
    ;;
  lock)
    # With Frameo off, ours is the only home app, so a boot goes straight to it.
    adb shell pm disable-user --user 0 net.frameo.frame
    adb shell locksettings set-disabled true
    send lock yes
    adb shell am start -n "$PKG/.Kiosk" >/dev/null
    ;;
  unlock) send lock no; adb shell pm enable net.frameo.frame ;;
  pin) send pin "$2" ;;
  firewall)
    send firewall "$2"
    # Android's "is there internet" probe would be dropped; don't ask, so Wi-Fi isn't marked broken.
    if [ "$2" = yes ]; then adb shell settings put global captive_portal_mode 0
    else adb shell settings delete global captive_portal_mode >/dev/null; fi
    ;;
  # ADB restarts when this changes: wait for it, so that whatever comes next finds the frame.
  remote) send remote "$2"; sleep 5; adb wait-for-device ;;
  wifilog)
    adb shell "su 0 sh -c 'cd /data/local/tmp; for f in wifi.log.1 wifi.log wifi-events.log*; do [ -f \$f ] && { echo \"##### \$f\"; cat \$f; }; done'"
    ;;
  remove)
    send firewall no
    send lock no
    adb shell dpm remove-active-admin "$PKG/.Admin"
    adb uninstall "$PKG"
    adb shell pm enable net.frameo.frame
    ;;
  *) echo "usage: setup.sh install | wifi SSID PASSWORD | url URL | flip yes|no | lock | unlock | pin 1234 | remote yes|no | firewall yes|no | wifilog | remove"; exit 1 ;;
esac
