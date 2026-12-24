package app.baderech.frame;

import android.app.Activity;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Handler;

/** ADB over Wi-Fi for half an hour, from the hidden menu. As on the home frame (HomeDash). */
final class AdbPanel {
  private static final int OPEN_MS = 30 * 60_000;
  private boolean open;

  private final Activity activity;
  private final Handler handler = new Handler();
  private final Runnable expire = this::off;

  AdbPanel(Activity activity) {
    this.activity = activity;
  }

  /** Closed to the local network. With remote access on, ADB stays listening, for Tailscale only. */
  void off() {
    handler.removeCallbacks(expire);
    open = false;
    apply();
  }

  boolean isOpen() {
    return open;
  }

  void on() {
    handler.removeCallbacks(expire);
    handler.postDelayed(expire, OPEN_MS);
    open = true;
    apply();
  }

  /**
   * Safe to call again and again. The firewall goes up before the port is opened, and if it can't
   * be put up the port stays shut.
   */
  void apply() {
    boolean remote = Kiosk.prefs(activity).getBoolean("remote", false);
    StringBuilder script = new StringBuilder();
    for (String tables : new String[] {"iptables", "ip6tables"}) {
      String t = tables + " -w ";
      script.append(t).append("-N kiosk_adb 2>/dev/null; ")
          .append(t).append("-C INPUT -p tcp --dport 5555 -j kiosk_adb 2>/dev/null || ")
          .append(t).append("-I INPUT -p tcp --dport 5555 -j kiosk_adb || exit 1; ")
          .append(t).append("-F kiosk_adb; ");
      if (!open)
        script.append(t).append("-A kiosk_adb -i tun+ -j RETURN && ")
            .append(t).append("-A kiosk_adb -i lo -j RETURN && ")
            .append(t).append("-A kiosk_adb -j DROP || exit 1; ");
    }
    String want = open || remote ? "5555" : "0";
    script.append("now=$(getprop service.adb.tcp.port); case \"$now\" in ''|-1) now=0;; esac; ")
        .append("[ \"$now\" = ").append(want).append(" ] || { setprop service.adb.tcp.port ").append(want)
        .append("; setprop ctl.restart adbd; }");
    Root.run(script.toString());
  }

  String address() {
    WifiManager wifi = (WifiManager) activity.getApplicationContext().getSystemService(Activity.WIFI_SERVICE);
    WifiInfo info = wifi.getConnectionInfo();
    int ip = info == null ? 0 : info.getIpAddress();
    if (ip == 0) return "Wi-Fi isn't connected.";
    return "adb connect " + (ip & 0xff) + "." + (ip >> 8 & 0xff) + "." + (ip >> 16 & 0xff) + "." + (ip >> 24 & 0xff) + ":5555";
  }
}
