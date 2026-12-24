package app.baderech.frame;

import android.content.Context;
import android.net.wifi.SupplicantState;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;

/**
 * Why the frame did or didn't get on a network, kept in files so it can be read back at home
 * (`setup.sh wifilog`): the system's Wi-Fi messages as they happen, and, while off the network, what it
 * sees around it. The frame forgets the time without a network, so trust the order and the uptime.
 */
final class WifiLog {
  private static final String DIR = "/data/local/tmp/";
  /** The network last written down as connected; null while off. */
  private static String joined;

  private WifiLog() {}

  static void tick(Context context) {
    WifiManager wifi = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    WifiInfo info = wifi.getConnectionInfo();
    boolean on = info != null && info.getSupplicantState() == SupplicantState.COMPLETED && info.getIpAddress() != 0;
    String now = on ? info.getSSID() : null;
    // On the same network as last time: nothing to say.
    boolean snapshot = now == null || !now.equals(joined);
    joined = now;
    new Thread(() -> Root.run(script(snapshot))).start();
  }

  private static String script(boolean snapshot) {
    String log = DIR + "wifi.log";
    String events = DIR + "wifi-events.log";
    String pid = DIR + "wifi-events.pid";
    // Started once per boot, and again if it ever dies. By its pid: a search by name finds this script.
    String script = "grep -qs logcat /proc/$(cat " + pid + " 2>/dev/null || echo none)/cmdline || { "
        + "setsid logcat -f " + events + " -r 256 -n 4 -v time -s wpa_supplicant DhcpClient "
        + "SupplicantStaIfaceHal WifiStateMachine WifiConfigManager BeitechaNet >/dev/null 2>&1 & "
        + "echo $! > " + pid + "; }; ";
    if (!snapshot) return script;
    return script
        + "[ $(stat -c %s " + log + " 2>/dev/null || echo 0) -gt 1000000 ] && mv " + log + " " + log + ".1; "
        + "{ echo \"== $(date) | up $(cut -d. -f1 /proc/uptime)s\"; "
        + "dumpsys wifi | grep -E '^mWifiInfo|^mNetworkInfo|ID: [0-9]+ SSID|NetworkSelection|hasEverConnected|recentFailure'; "
        + "ip -4 addr show wlan0 | grep inet; ip route show table wlan0 | grep default; "
        + "dumpsys wifiscanner | sed -n '/^Latest scan results:/,/^$/p'; "
        + "} >> " + log + " 2>&1";
  }
}
