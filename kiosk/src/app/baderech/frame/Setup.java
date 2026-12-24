package app.baderech.frame;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiManager;
import android.util.Log;

/** Settings sent over adb (kiosk/setup.sh): the page, which way is up, a Wi-Fi network, the lock. */
public class Setup extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    SharedPreferences.Editor prefs = Kiosk.prefs(context).edit();
    if (intent.hasExtra("url")) prefs.putString("url", intent.getStringExtra("url"));
    if (intent.hasExtra("flip")) prefs.putInt("rotation", intent.getStringExtra("flip").equals("yes") ? 1 : 3);
    if (intent.hasExtra("lock")) prefs.putBoolean("lock", intent.getStringExtra("lock").equals("yes"));
    if (intent.hasExtra("remote")) prefs.putBoolean("remote", intent.getStringExtra("remote").equals("yes"));
    if (intent.hasExtra("firewall")) prefs.putBoolean("firewall", intent.getStringExtra("firewall").equals("yes"));
    if (intent.hasExtra("pin")) prefs.putString("pin", intent.getStringExtra("pin"));
    prefs.commit();
    if (intent.hasExtra("ssid")) addNetwork(context, intent.getStringExtra("ssid"), intent.getStringExtra("password"));
    if (Kiosk.current != null) Kiosk.current.apply();
  }

  /** Remembered beside the networks already known; Android joins whichever is in range. */
  static boolean addNetwork(Context context, String ssid, String password) {
    WifiManager wifi = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    WifiConfiguration network = new WifiConfiguration();
    network.SSID = "\"" + ssid + "\"";
    if (password == null || password.isEmpty()) network.allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE);
    else network.preSharedKey = "\"" + password + "\"";
    wifi.setWifiEnabled(true);
    int id = wifi.addNetwork(network);
    if (id >= 0) {
      wifi.enableNetwork(id, false);
      wifi.saveConfiguration();
      wifi.reconnect();
    }
    Log.i("BeitechaFrame", (id >= 0 ? "added Wi-Fi " : "could not add Wi-Fi ") + ssid);
    return id >= 0;
  }
}
