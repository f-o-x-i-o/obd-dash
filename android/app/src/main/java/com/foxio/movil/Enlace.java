package com.foxio.movil;

import android.annotation.SuppressLint;
import android.bluetooth.*;
import android.content.Context;
import android.os.SystemClock;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * Única conexión con el adaptador (acepta una sola a la vez). La usan por turnos la pantalla y el grabador:
 * con la app a la vista manda la pantalla; si no, el grabador. Los métodos bloquean: no llamarlos desde el hilo principal.
 */
@SuppressLint("MissingPermission")
@SuppressWarnings("deprecation")
final class Enlace {
  interface Oyente { void datos(String s); void corte(); }
  static final Enlace YO = new Enlace();
  private static final UUID CCCD = u("2902");
  private static final UUID[] SVCS = { u("fff0"), u("ffe0"), u("18f0"), UUID.fromString("e7810a71-73ae-499d-8c15-faa9aef0c3f2") };
  private static UUID u(String s) { return UUID.fromString("0000" + s + "-0000-1000-8000-00805f9b34fb"); }

  private final Object mon = new Object();
  private final StringBuilder buf = new StringBuilder();
  private BluetoothGatt gatt;
  private BluetoothGattCharacteristic tx;
  private boolean listo, fallo, escrito;
  private volatile boolean pantalla;
  private Oyente oyente;

  boolean pantalla() { return pantalla; }
  /** La pantalla toma o deja el adaptador. El grabador lo nota y suelta lo que estaba haciendo. */
  void pantalla(boolean si, Oyente o) { synchronized (mon) { pantalla = si; oyente = si ? o : null; mon.notifyAll(); } }
  boolean conectado() { synchronized (mon) { return listo; } }

  /** Conecta si hace falta. Con esperar=true Android conecta solo cuando el adaptador aparece. */
  boolean abrir(Context c, String mac, boolean paraPantalla, boolean esperar, long ms) {
    final BluetoothGatt mio;
    synchronized (mon) {
      if (listo && gatt != null && gatt.getDevice().getAddress().equalsIgnoreCase(mac)) return true;
      soltar();
      BluetoothManager bm = c.getSystemService(BluetoothManager.class);
      BluetoothAdapter ad = bm == null ? null : bm.getAdapter();
      if (ad == null || !ad.isEnabled()) return false;
      fallo = false;
      try { gatt = ad.getRemoteDevice(mac.toUpperCase(Locale.ROOT)).connectGatt(c.getApplicationContext(), esperar, cb, BluetoothDevice.TRANSPORT_LE); }
      catch (RuntimeException e) { return false; }
      mio = gatt;
      if (mio == null) return false;
      esperar(() -> listo || fallo || gatt != mio || pantalla != paraPantalla, ms);
      if (listo && gatt == mio) return true;
      if (gatt == mio) soltar();
      return false;
    }
  }
  void cerrar() { synchronized (mon) { soltar(); mon.notifyAll(); } }
  private void soltar() {
    BluetoothGatt g = gatt; gatt = null; tx = null; listo = false;
    if (g != null) { g.disconnect(); g.close(); }
  }
  private interface Cond { boolean ok(); }
  private void esperar(Cond c, long ms) {
    long fin = SystemClock.elapsedRealtime() + ms;
    while (!c.ok()) {
      long q = fin - SystemClock.elapsedRealtime(); if (q <= 0) return;
      try { mon.wait(q); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return; }
    }
  }

  boolean escribir(String s) {
    byte[] b = s.getBytes(StandardCharsets.US_ASCII);
    synchronized (mon) {
      for (int i = 0; i < b.length; i += 20) {
        if (!listo || tx == null) return false;
        escrito = false;
        tx.setWriteType((tx.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0
            ? BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT : BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE);
        tx.setValue(Arrays.copyOfRange(b, i, Math.min(b.length, i + 20)));
        if (!gatt.writeCharacteristic(tx)) return false;
        esperar(() -> escrito || !listo, 2000);
        if (!escrito) return false;
      }
      return true;
    }
  }
  /** Pedido del grabador: manda y espera el '>'. null si se cortó, venció el tiempo o la pantalla tomó el adaptador. */
  String pedir(String cmd, long ms) {
    synchronized (mon) {
      if (pantalla) return null;
      buf.setLength(0);
      if (!escribir(cmd + "\r")) return null;
      esperar(() -> buf.indexOf(">") >= 0 || !listo || pantalla, ms);
      int i = buf.indexOf(">");
      return i < 0 ? null : buf.substring(0, i);
    }
  }

  private final BluetoothGattCallback cb = new BluetoothGattCallback() {
    @Override public void onConnectionStateChange(BluetoothGatt g, int st, int nuevo) {
      Oyente o = null;
      synchronized (mon) {
        if (g != gatt) return;
        if (nuevo == BluetoothProfile.STATE_CONNECTED && st == BluetoothGatt.GATT_SUCCESS) { if (!g.discoverServices()) fallo = true; }
        else { if (listo) o = oyente; fallo = true; soltar(); }
        mon.notifyAll();
      }
      if (o != null) o.corte();
    }
    @Override public void onServicesDiscovered(BluetoothGatt g, int st) {
      synchronized (mon) { if (g == gatt && !suscribir(g)) fallo = true; mon.notifyAll(); }
    }
    @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int st) {
      synchronized (mon) { if (g != gatt) return; if (st == BluetoothGatt.GATT_SUCCESS) listo = true; else fallo = true; mon.notifyAll(); }
    }
    @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int st) {
      synchronized (mon) { if (g == gatt) { escrito = true; mon.notifyAll(); } }
    }
    @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
      String s = new String(c.getValue(), StandardCharsets.US_ASCII); Oyente o;
      synchronized (mon) { if (g != gatt) return; o = oyente; if (o == null) { buf.append(s); mon.notifyAll(); } }
      if (o != null) o.datos(s);
    }
  };
  private boolean suscribir(BluetoothGatt g) {
    int nt = BluetoothGattCharacteristic.PROPERTY_NOTIFY, in = BluetoothGattCharacteristic.PROPERTY_INDICATE;
    int w = BluetoothGattCharacteristic.PROPERTY_WRITE | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE;
    for (UUID id : SVCS) {
      BluetoothGattService s = g.getService(id); if (s == null) continue;
      BluetoothGattCharacteristic n = null, e = null;
      for (BluetoothGattCharacteristic c : s.getCharacteristics()) {
        if (n == null && (c.getProperties() & (nt | in)) != 0) n = c;
        if (e == null && (c.getProperties() & w) != 0) e = c;
      }
      if (n == null) continue;
      if ((n.getProperties() & w) != 0) e = n;
      BluetoothGattDescriptor d = n.getDescriptor(CCCD);
      if (e == null || d == null) continue;
      tx = e;
      d.setValue((n.getProperties() & nt) != 0 ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE);
      return g.setCharacteristicNotification(n, true) && g.writeDescriptor(d);
    }
    return false;
  }
}
