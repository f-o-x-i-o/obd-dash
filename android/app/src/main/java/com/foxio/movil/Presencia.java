package com.foxio.movil;

import android.annotation.TargetApi;
import android.companion.*;
import android.content.Context;
import android.os.Build;

/** Android llama acá cuando el adaptador aparece cerca, aunque la app esté cerrada. La desaparición se ignora: un adaptador conectado deja de anunciarse. */
@SuppressWarnings("deprecation")
public final class Presencia extends CompanionDeviceService {
  @Override public void onDeviceAppeared(String mac) { Grabador.arrancar(this); }
  @Override public void onDeviceAppeared(AssociationInfo a) { Grabador.arrancar(this); }
  @TargetApi(36) @Override public void onDevicePresenceEvent(DevicePresenceEvent e) {
    if (e.getEvent() == DevicePresenceEvent.EVENT_BLE_APPEARED || e.getEvent() == DevicePresenceEvent.EVENT_BT_CONNECTED) Grabador.arrancar(this);
  }

  /** Pide que Android avise. Se repite al abrir la app: es inofensivo. */
  static void observar(Context c) {
    String mac = Grabador.prefs(c).getString("mac", null); if (mac == null) return;
    CompanionDeviceManager m = c.getSystemService(CompanionDeviceManager.class);
    try {
      if (Build.VERSION.SDK_INT >= 36) {
        for (AssociationInfo a : m.getMyAssociations()) if (a.getDeviceMacAddress() != null && a.getDeviceMacAddress().toString().equalsIgnoreCase(mac))
          m.startObservingDevicePresence(new ObservingDevicePresenceRequest.Builder().setAssociationId(a.getId()).build());
      } else m.startObservingDevicePresence(mac);
    } catch (RuntimeException e) { Grabador.prefs(c).edit().putString("error", e.toString()).apply(); }
  }
}
