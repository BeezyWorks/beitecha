package app.baderech.frame;

import android.app.admin.DeviceAdminReceiver;

/** Present so the app can be made device owner, which is what lets it lock the screen to itself. */
public class Admin extends DeviceAdminReceiver {}
