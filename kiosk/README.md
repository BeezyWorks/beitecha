# The touch frame's kiosk app

Turns a Frameo picture frame into a shul's touch frame display (`/<slug>/display/<id>`): full screen, upright,
locked, back by itself after a restart. Built with the Android command line tools alone.

## Setting up a frame

1. In the admin (or over MCP), add a display with `kind: 'frame'`.
2. On the frame: Settings → About → turn on **Beta Program**, then **ADB Access**. Plug it into the computer and
   allow this computer.
3. ```
   kiosk/setup.sh install
   kiosk/setup.sh wifi "network" "password"     # once per network; it joins whichever is in range
   kiosk/setup.sh url https://beitecha.baderech.app/<slug>/display/<id>
   kiosk/setup.sh lock
   ```

`flip yes` if it hangs the other way up (or rotate it from the hidden menu). `pin 1234` changes the menu's password. `unlock` gives Frameo back beside it;
`remove` uninstalls and restores Frameo.

## When it won't join a network

`setup.sh wifilog` prints what the frame saw: the system's Wi-Fi messages, and every 30 seconds while off the
network, the saved networks' state and every access point in range. It survives restarts. The frame forgets the
time without a network, so go by order and uptime.

## The hidden menu

Hold the top right corner of the picture for 3 seconds and enter the password (4135). Nothing happens on Shabbos
or Yom Tov (the app asks the page whether it takes touch).

- **Wi-Fi**: pick a network in range (or type a hidden one's name) and its password.
- **Rotate screen**: a quarter turn each time, remembered.
- **ADB over Wi-Fi**: then `adb connect <address>:5555`. Off again after 30 minutes. The frame checks ADB keys,
  so allow a new computer over USB first.

## Remote access

`kiosk/setup.sh remote yes` leaves ADB listening, with a firewall that answers only over Tailscale (`tun+`). The
hidden menu still opens it to the local Wi-Fi for 30 minutes.

Set up Tailscale first: install the APK from pkgs.tailscale.com, sign in with a one-time auth key tagged `tag:kiosk`
(Accounts → ⋮ → Use an auth key; the tailnet policy lets that tag start no connections), turn off "Use Tailscale
DNS", and `adb shell settings put secure always_on_vpn_app com.tailscale.ipn` so it reconnects after a restart
(`unlock` the kiosk while doing this). The first frame is `frame` on the tailnet: `adb connect frame:5555`, from a
computer whose ADB key the frame already accepted over USB.

## Firewall

`kiosk/setup.sh firewall yes`: only this app (https, not the local network), Tailscale and Android's names, clock
and address may start a connection; replies always go out. The page itself may load only from its own host. The
rules come back with the app after each restart. Anything with root can remove them, and this firmware's `su`
answers any app: to guarantee the separation, put the frame on a network apart from the shul's computers.

## What the firmware needs (Frameo, Rockchip, Android 8.1, first set up 2026-12-21)

- A leftover `com.zeasn.frame` entry is written back into `/data/system/device_policies.xml` at every boot, so our
  device admin is forgotten. The app re-adds itself with `su` (which answers any app on this firmware) and then locks.
- After a boot the screen stays landscape whatever is asked, until the rotation setting changes: the app changes it.
- Frameo is disabled (not removed) while locked, so ours is the only home app.
- The app is the device owner and `testOnly`, so `adb shell dpm remove-active-admin` can always take it back.
- `com.adups.fota` (the maker's over-the-air updater) could undo all this, so disable it:
  `adb shell pm disable-user --user 0 com.adups.fota`.
- Signed with `~/.android/debug.keystore` of the computer that installed it; an update needs the same key.
