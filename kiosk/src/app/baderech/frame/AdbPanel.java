package app.baderech.frame;

import android.app.Activity;
import android.app.AlertDialog;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.SystemClock;
import android.text.InputType;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.Toast;

/** ADB over Wi-Fi for half an hour, behind a password. As on the home frame (HomeDash). */
final class AdbPanel {
  private static final String DEFAULT_PIN = "4135";
  private static final int OPEN_MS = 30 * 60_000;
  private static int misses;
  private static long blockedUntil;

  private final Activity activity;
  private final Handler handler = new Handler();
  private final Runnable expire = this::off;

  AdbPanel(Activity activity) {
    this.activity = activity;
  }

  void off() {
    handler.removeCallbacks(expire);
    port("0");
  }

  private void on() {
    handler.removeCallbacks(expire);
    handler.postDelayed(expire, OPEN_MS);
    port("5555");
  }

  /** Restarts adbd only when the port has to change. */
  private void port(String want) {
    Root.run("now=$(getprop service.adb.tcp.port); case \"$now\" in ''|-1) now=0;; esac; "
        + "[ \"$now\" = " + want + " ] || { setprop service.adb.tcp.port " + want + "; setprop ctl.restart adbd; }");
  }

  void show() {
    EditText pin = new EditText(activity);
    pin.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
    pin.setHint("Password");
    AlertDialog dialog = new AlertDialog.Builder(activity, android.R.style.Theme_Material_Dialog_Alert)
        .setTitle("ADB over Wi-Fi")
        .setMessage("It switches itself off after 30 minutes.\n\n" + address())
        .setView(pin)
        .setPositiveButton("Turn on", (d, w) -> submit(pin.getText().toString()))
        .setNeutralButton("Turn off", (d, w) -> {
          off();
          say("ADB over Wi-Fi is off");
        })
        .setNegativeButton("Cancel", null)
        .create();
    dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
    dialog.show();
    // Gone by itself if nobody uses it.
    handler.postDelayed(() -> {
      if (dialog.isShowing() && !activity.isDestroyed()) dialog.dismiss();
    }, 60_000);
  }

  private void submit(String typed) {
    long now = SystemClock.elapsedRealtime();
    if (now < blockedUntil) {
      say("Too many tries. Wait ten minutes.");
      return;
    }
    if (!typed.equals(Kiosk.prefs(activity).getString("pin", DEFAULT_PIN))) {
      if (++misses >= 5) {
        misses = 0;
        blockedUntil = now + 10 * 60_000;
      }
      say("Wrong password");
      return;
    }
    misses = 0;
    on();
    say("ADB over Wi-Fi is on for 30 minutes. " + address());
  }

  private String address() {
    WifiManager wifi = (WifiManager) activity.getApplicationContext().getSystemService(Activity.WIFI_SERVICE);
    WifiInfo info = wifi.getConnectionInfo();
    int ip = info == null ? 0 : info.getIpAddress();
    if (ip == 0) return "Wi-Fi isn't connected.";
    return "adb connect " + (ip & 0xff) + "." + (ip >> 8 & 0xff) + "." + (ip >> 16 & 0xff) + "." + (ip >> 24 & 0xff) + ":5555";
  }

  private void say(String text) {
    Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
  }
}
