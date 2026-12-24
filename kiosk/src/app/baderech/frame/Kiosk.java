package app.baderech.frame;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import java.io.ByteArrayInputStream;
import android.util.Log;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** The frame's home screen: one web page, full screen, always on. */
public class Kiosk extends Activity {
  static Kiosk current;
  private static final int RETRY_MS = 30_000;
  private final Handler handler = new Handler();
  private WebView web;
  private String loaded;
  private static final int CHECK_MS = 30_000;
  private static final int HOLD_MS = 3_000;
  private final Handler checks = new Handler();
  private final Handler corner = new Handler();
  private AdbPanel adb;
  private Menu menu;
  /** The corner was held long enough: the page must not see the rest of this touch. */
  private boolean swallow;

  /** The firmware forgets the device admin at every boot (see README), so keep putting things back. */
  private final Runnable check = new Runnable() {
    @Override
    public void run() {
      lock(prefs(Kiosk.this).getBoolean("lock", false));
      turnScreen();
      adb.apply();
      firewall();
      WifiLog.tick(Kiosk.this);
      checks.postDelayed(this, CHECK_MS);
    }
  };

  static SharedPreferences prefs(Context context) {
    return context.getSharedPreferences("kiosk", MODE_PRIVATE);
  }

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    current = this;
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
        | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
        | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
    WebView.setWebContentsDebuggingEnabled(true); // reachable only over adb
    adb = new AdbPanel(this);
    adb.off(); // never left open by an earlier run
    menu = new Menu(this, adb);
    start();
    checks.postDelayed(check, 5_000);
  }

  private void start() {
    web = new WebView(this);
    web.setBackgroundColor(0xff000000);
    web.setLongClickable(false);
    web.setOnLongClickListener(v -> true);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setDatabaseEnabled(true);
    settings.setTextZoom(100);
    web.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        // A link never leaves the shul's own site: there is no way back.
        Uri home = Uri.parse(loaded);
        return !request.getUrl().getHost().equals(home.getHost());
      }

      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return refuse(request);
      }

      @Override
      public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (!request.isForMainFrame()) return;
        Log.w("BeitechaNet", "page failed: " + error.getDescription());
        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(() -> web.loadUrl(loaded), RETRY_MS);
      }

      @Override
      public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        view.destroy();
        loaded = null;
        start();
        apply();
        return true;
      }
    });
    // The service worker fetches by itself, past the client above.
    ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
        return refuse(request);
      }
    });
    setContentView(web);
  }

  @Override
  protected void onResume() {
    super.onResume();
    apply();
  }

  /** Brings the screen in line with the settings; safe to call again and again. */
  void apply() {
    SharedPreferences prefs = prefs(this);
    setRequestedOrientation(ORIENTATIONS[rotation()]);
    String url = prefs.getString("url", null);
    if (url != null && !url.equals(loaded)) {
      loaded = url;
      web.loadUrl(url);
    }
    lock(prefs.getBoolean("lock", false));
    adb.apply();
    firewall();
  }

  /** By quarter turns from how the panel is wired (landscape); upright on a frame is 3. */
  private static final int[] ORIENTATIONS = {
    ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE,
    ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT,
    ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE,
    ActivityInfo.SCREEN_ORIENTATION_PORTRAIT,
  };

  private int rotation() {
    return prefs(this).getInt("rotation",
        prefs(this).getBoolean("flip", false) ? Surface.ROTATION_90 : Surface.ROTATION_270);
  }

  /** A quarter turn more, from the menu. */
  void rotate() {
    prefs(this).edit().putInt("rotation", (rotation() + 1) % 4).commit();
    apply();
    handler.postDelayed(this::turnScreen, 500);
  }

  /**
   * After a boot the firmware ignores which way the app and the settings ask for, until the setting
   * changes; and the frame's sensor would turn the picture with it. So pin it, and nudge it if needed.
   */
  private void turnScreen() {
    int wanted = rotation();
    if (getWindowManager().getDefaultDisplay().getRotation() == wanted) return;
    Root.run("settings put system accelerometer_rotation 0; settings put system user_rotation " + (wanted + 1) % 4
        + "; sleep 1; settings put system user_rotation " + wanted);
  }

  private void firewall() {
    Firewall.apply(this, prefs(this).getBoolean("firewall", false));
  }

  /** The page gets its own site and nothing else; null lets the request through. */
  private WebResourceResponse refuse(WebResourceRequest request) {
    Uri url = request.getUrl();
    String scheme = url.getScheme();
    if (!"http".equals(scheme) && !"https".equals(scheme)) return null;
    if (loaded != null && "https".equals(scheme) && url.getHost().equals(Uri.parse(loaded).getHost())) return null;
    Log.i("BeitechaFrame", "refused " + url.getHost());
    return new WebResourceResponse("text/plain", "utf-8", 403, "Refused", null, new ByteArrayInputStream(new byte[0]));
  }

  /** As device owner: home for good, no status bar, no way out. */
  private void lock(boolean wanted) {
    DevicePolicyManager policy = (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
    if (!policy.isDeviceOwnerApp(getPackageName())) return;
    ComponentName admin = new ComponentName(this, Admin.class);
    if (wanted && !policy.isAdminActive(admin)) {
      Root.run("dpm set-active-admin " + admin.flattenToShortString());
      if (!policy.isAdminActive(admin)) {
        Log.w("BeitechaFrame", "not yet device admin");
        return;
      }
    }
    ActivityManager activities = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
    boolean locked = activities.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE;
    if (wanted) {
      IntentFilter home = new IntentFilter(Intent.ACTION_MAIN);
      home.addCategory(Intent.CATEGORY_HOME);
      home.addCategory(Intent.CATEGORY_DEFAULT);
      policy.addPersistentPreferredActivity(admin, home, new ComponentName(this, Kiosk.class));
      policy.setLockTaskPackages(admin, new String[] {getPackageName()});
      policy.setKeyguardDisabled(admin, true);
      if (!locked) startLockTask();
    } else if (policy.isAdminActive(admin)) {
      policy.clearPackagePersistentPreferredActivities(admin, getPackageName());
      if (locked) stopLockTask();
    }
  }

  @Override
  public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    if (focused)
      getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
          | View.SYSTEM_UI_FLAG_FULLSCREEN
          | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
          | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
          | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
          | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }

  @Override
  public void onBackPressed() {}

  /** Holding the top right corner for three seconds opens the hidden menu. */
  @Override
  public boolean dispatchTouchEvent(MotionEvent event) {
    boolean inCorner = event.getX() > web.getWidth() * 0.75f && event.getY() < web.getHeight() * 0.12f;
    switch (event.getActionMasked()) {
      case MotionEvent.ACTION_DOWN:
        swallow = false;
        if (inCorner) corner.postDelayed(this::openMenu, HOLD_MS);
        break;
      case MotionEvent.ACTION_MOVE:
        if (!inCorner) corner.removeCallbacksAndMessages(null);
        break;
      default:
        corner.removeCallbacksAndMessages(null);
    }
    return swallow || super.dispatchTouchEvent(event);
  }

  /** Nothing on Shabbos and Yom Tov: the page says so by taking no touch (Frame.tsx). */
  private void openMenu() {
    web.evaluateJavascript("!!document.querySelector('[style*=\"touch-action: none\"]')", held -> {
      Log.i("BeitechaFrame", "corner held, page locked: " + held);
      if ("true".equals(held)) return;
      MotionEvent cancel = MotionEvent.obtain(0, 0, MotionEvent.ACTION_CANCEL, 0, 0, 0);
      super.dispatchTouchEvent(cancel);
      cancel.recycle();
      swallow = true;
      menu.open();
    });
  }
}
