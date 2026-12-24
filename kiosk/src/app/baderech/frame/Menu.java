package app.baderech.frame;

import android.app.AlertDialog;
import android.content.Context;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.SystemClock;
import android.text.InputType;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The hidden menu, behind a password: join a network, turn the picture, open ADB over Wi-Fi. */
final class Menu {
  private static final String DEFAULT_PIN = "4135";
  /** A dialog left alone goes away, so the display comes back by itself. */
  private static final int IDLE_MS = 3 * 60_000;
  /** One line of `dumpsys wifiscanner`: address, frequency, strength, age, name, what it asks for. */
  private static final Pattern SEEN = Pattern.compile(
      "(?m)^\\s+[0-9a-f:]{17}\\s+\\d+\\s+-?\\d+\\s+\\S+\\s+(.*?)\\s*(\\[\\S*)\\s*$");
  private static final Pattern NAME = Pattern.compile("SSID: (.*?), BSSID:");
  private static int misses;
  private static long blockedUntil;

  private final Kiosk kiosk;
  private final AdbPanel adb;
  private final Handler handler = new Handler();
  private AlertDialog dialog;
  private final Runnable idle = () -> {
    if (dialog != null && dialog.isShowing() && !isGone()) dialog.dismiss();
  };

  Menu(Kiosk kiosk, AdbPanel adb) {
    this.kiosk = kiosk;
    this.adb = adb;
  }

  /** Asks for the password, then offers the menu. */
  void open() {
    EditText pin = field("Password", InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
    show(builder("Password").setView(pin)
        .setPositiveButton("OK", (d, w) -> {
          hideKeyboard(pin);
          submit(pin.getText().toString());
        })
        .setNegativeButton("Cancel", null), true);
  }

  private void submit(String typed) {
    long now = SystemClock.elapsedRealtime();
    if (now < blockedUntil) {
      say("Too many tries. Wait ten minutes.");
      return;
    }
    if (!typed.equals(Kiosk.prefs(kiosk).getString("pin", DEFAULT_PIN))) {
      if (++misses >= 5) {
        misses = 0;
        blockedUntil = now + 10 * 60_000;
      }
      say("Wrong password");
      return;
    }
    misses = 0;
    items();
  }

  private void items() {
    String[] items = {"Wi-Fi", "Rotate screen", adb.isOpen() ? "Turn ADB over Wi-Fi off" : "Turn ADB over Wi-Fi on (30 minutes)"};
    show(builder(status())
        .setItems(items, (d, which) -> {
          if (which == 0) scan();
          else if (which == 1) {
            kiosk.rotate();
            // Again, to turn it further.
            handler.postDelayed(this::items, 2_000);
          } else if (adb.isOpen()) {
            adb.off();
            say("ADB over Wi-Fi is off");
          } else {
            adb.on();
            say("ADB over Wi-Fi is on for 30 minutes. " + adb.address());
          }
        })
        .setNegativeButton("Close", null), false);
  }

  private String status() {
    WifiInfo info = wifi().getConnectionInfo();
    if (info == null || info.getIpAddress() == 0) return "Not connected";
    // Android keeps the name from apps without the location permission; the system's own listing has it.
    Matcher name = NAME.matcher(Root.read("dumpsys wifi | grep '^mWifiInfo'"));
    return name.find() ? "On " + name.group(1) : "Connected";
  }

  private void scan() {
    wifi().setWifiEnabled(true);
    wifi().startScan();
    say("Looking for networks…");
    handler.postDelayed(this::networks, 4_000);
  }

  /** What is in range, strongest first, as the system's scanner lists them (no location permission needed). */
  private void networks() {
    if (isGone()) return;
    // Name to whether it takes no password.
    Map<String, Boolean> seen = new LinkedHashMap<>();
    Matcher line = SEEN.matcher(Root.read("dumpsys wifiscanner | sed -n '/^Latest scan results:/,/^$/p'"));
    while (line.find()) {
      String name = line.group(1);
      String flags = line.group(2);
      if (!name.isEmpty() && !seen.containsKey(name))
        seen.put(name, !flags.contains("PSK") && !flags.contains("EAP") && !flags.contains("WEP"));
    }
    ArrayList<String> names = new ArrayList<>(seen.keySet());
    ArrayList<String> rows = new ArrayList<>(names);
    rows.add("Another network…");
    show(builder(names.isEmpty() ? "No networks found" : "Choose a network")
        .setItems(rows.toArray(new String[0]), (d, which) -> {
          if (which == names.size()) join(null, false);
          else join(names.get(which), seen.get(names.get(which)));
        })
        .setPositiveButton("Look again", (d, w) -> scan())
        .setNegativeButton("Close", null), false);
  }

  /** The password is shown as typed: a slip costs a trip. A null name is one to type in. */
  private void join(String ssid, boolean open) {
    if (open) {
      connect(ssid, "");
      return;
    }
    EditText name = field("Network name", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
    EditText password = field("Password", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
    LinearLayout form = new LinearLayout(kiosk);
    form.setOrientation(LinearLayout.VERTICAL);
    if (ssid == null) form.addView(name);
    form.addView(password);
    show(builder(ssid == null ? "Another network" : ssid).setView(form)
        .setPositiveButton("Connect", (d, w) -> {
          hideKeyboard(password);
          connect(ssid == null ? name.getText().toString() : ssid, password.getText().toString());
        })
        .setNegativeButton("Cancel", null), true);
    showKeyboard(ssid == null ? name : password);
  }

  private void connect(String ssid, String password) {
    if (!Setup.addNetwork(kiosk, ssid, password)) {
      say("Could not save that network. A password has at least 8 characters.");
      return;
    }
    say("Connecting to " + ssid + "…");
    handler.postDelayed(() -> {
      if (!isGone()) items();
    }, 10_000);
  }

  private EditText field(String hint, int type) {
    EditText field = new EditText(kiosk);
    field.setInputType(type);
    field.setHint(hint);
    return field;
  }

  /** Asking the window for it isn't enough after another dialog; ask for the field once it's there. */
  private void showKeyboard(EditText field) {
    field.requestFocus();
    field.postDelayed(() -> ((InputMethodManager) kiosk.getSystemService(Context.INPUT_METHOD_SERVICE))
        .showSoftInput(field, InputMethodManager.SHOW_IMPLICIT), 300);
  }

  /** It otherwise stays up over the next dialog. */
  private void hideKeyboard(EditText field) {
    InputMethodManager keyboard = (InputMethodManager) kiosk.getSystemService(Context.INPUT_METHOD_SERVICE);
    keyboard.hideSoftInputFromWindow(field.getWindowToken(), 0);
  }

  private AlertDialog.Builder builder(String title) {
    return new AlertDialog.Builder(kiosk, android.R.style.Theme_Material_Dialog_Alert).setTitle(title);
  }

  private void show(AlertDialog.Builder builder, boolean keyboard) {
    if (isGone()) return;
    handler.removeCallbacksAndMessages(null);
    dialog = builder.create();
    // A stray tap beside it would throw away a half typed password.
    dialog.setCanceledOnTouchOutside(false);
    dialog.getWindow().setSoftInputMode(keyboard ? WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE
        : WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
    dialog.show();
    handler.postDelayed(idle, IDLE_MS);
  }

  private boolean isGone() {
    return kiosk.isDestroyed();
  }

  private WifiManager wifi() {
    return (WifiManager) kiosk.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
  }

  private void say(String text) {
    Toast.makeText(kiosk, text, Toast.LENGTH_LONG).show();
  }
}
