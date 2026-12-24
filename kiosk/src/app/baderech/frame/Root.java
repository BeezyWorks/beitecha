package app.baderech.frame;

import android.util.Log;

/** This firmware's `su` answers any app; it is the only way to the two things below. */
final class Root {
  private Root() {}

  static boolean run(String command) {
    try {
      Process process = new ProcessBuilder("/system/xbin/su", "0", "sh", "-c", command).redirectErrorStream(true).start();
      StringBuilder out = new StringBuilder();
      byte[] buffer = new byte[1024];
      for (int n; (n = process.getInputStream().read(buffer)) > 0; ) out.append(new String(buffer, 0, n));
      int code = process.waitFor();
      Log.i("BeitechaFrame", "su " + command + " -> " + code + " " + out.toString().trim());
      return code == 0;
    } catch (Exception e) {
      Log.w("BeitechaFrame", "su " + command, e);
      return false;
    }
  }

  /** What the command printed, or nothing if it couldn't run. */
  static String read(String command) {
    try {
      Process process = new ProcessBuilder("/system/xbin/su", "0", "sh", "-c", command).start();
      StringBuilder out = new StringBuilder();
      byte[] buffer = new byte[4096];
      for (int n; (n = process.getInputStream().read(buffer)) > 0; ) out.append(new String(buffer, 0, n, "UTF-8"));
      process.waitFor();
      return out.toString();
    } catch (Exception e) {
      Log.w("BeitechaFrame", "su " + command, e);
      return "";
    }
  }
}
