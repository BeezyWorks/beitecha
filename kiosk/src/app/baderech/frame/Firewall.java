package app.baderech.frame;

import android.content.Context;
import android.content.pm.PackageManager;
import android.util.Log;

/**
 * Who on the frame may start a connection: this app (the display, https only, never the local network),
 * Tailscale, and the little Android needs to stay online (names, clock, address). Replies always go out,
 * so ADB sessions coming in work. Everything else is dropped.
 *
 * The rules are gone after a restart until this puts them back. Whoever has root can remove them.
 */
final class Firewall {
  private static final String TAILSCALE = "com.tailscale.ipn";
  /** The first call after a start rewrites the rules, so an updated app brings its own. */
  private static boolean fresh = true;

  private Firewall() {}

  static void apply(Context context, boolean wanted) {
    int self = context.getApplicationInfo().uid;
    int tailscale;
    try {
      tailscale = context.getPackageManager().getApplicationInfo(TAILSCALE, 0).uid;
    } catch (PackageManager.NameNotFoundException e) {
      tailscale = -1;
    }
    StringBuilder script = new StringBuilder();
    for (String tables : new String[] {"iptables", "ip6tables"}) {
      boolean six = tables.equals("ip6tables");
      String t = tables + " -w ";
      if (!wanted) {
        script.append(t).append("-D OUTPUT -j kiosk_out 2>/dev/null; ");
        continue;
      }
      if (!fresh) script.append(t).append("-C OUTPUT -j kiosk_out 2>/dev/null || ");
      script.append("{ ").append(t).append("-N kiosk_out 2>/dev/null; ").append(t).append("-F kiosk_out && ");
      String add = t + "-A kiosk_out ";
      rule(script, add, "-m state --state ESTABLISHED,RELATED -j RETURN");
      rule(script, add, "-o lo -j RETURN");
      if (tailscale >= 0) rule(script, add, "-m owner --uid-owner " + tailscale + " -j RETURN");
      // Nothing else opens a connection into the tailnet.
      rule(script, add, "-o tun+ -j DROP");
      rule(script, add, six ? "-p icmpv6 -j RETURN" : "-p udp --sport 68 --dport 67 -j RETURN");
      if (six) rule(script, add, "-p udp --sport 546 --dport 547 -j RETURN");
      for (String protocol : new String[] {"udp", "tcp"}) {
        rule(script, add, "-p " + protocol + " --dport 53 -m owner --uid-owner 0 -j RETURN");
        rule(script, add, "-p " + protocol + " --dport 53 -m owner --uid-owner " + self + " -j RETURN");
      }
      rule(script, add, "-p udp --dport 123 -m owner --uid-owner 1000 -j RETURN");
      for (String local : six ? new String[] {"fc00::/7", "fe80::/10"}
          : new String[] {"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16"})
        rule(script, add, "-d " + local + " -j DROP");
      for (String protocol : new String[] {"tcp", "udp"})
        rule(script, add, "-p " + protocol + " --dport 443 -m owner --uid-owner " + self + " -j RETURN");
      // Hooked in only once it is whole: a rule that fails leaves the frame open, not cut off.
      script.append(add).append("-j DROP && { ").append(t).append("-C OUTPUT -j kiosk_out 2>/dev/null || ")
          .append(t).append("-I OUTPUT -j kiosk_out; }; }; ");
    }
    if (Root.run(script.toString())) fresh = false;
    else if (wanted) Log.w("BeitechaFrame", "firewall not applied");
  }

  private static void rule(StringBuilder script, String add, String rule) {
    script.append(add).append(rule).append(" && ");
  }
}
