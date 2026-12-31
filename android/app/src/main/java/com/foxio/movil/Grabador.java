package com.foxio.movil;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;

/** Servicio que sigue vivo con la app cerrada o la pantalla apagada: se conecta, espera al motor y graba el viaje. */
public final class Grabador extends Service {
  private static final long SIN_ADAPTADOR = 30 * 60000L; // después se apaga; Android lo despierta cuando vuelve a aparecer
  private Thread hilo;
  private static final long ATENTO = 15 * 60000L;        // recién conectado o recién estacionado: mira seguido, con el teléfono despierto
  private final Object pulso = new Object();
  private boolean toque;
  private PowerManager.WakeLock despierto;
  private String cartel = "";

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("foxio", MODE_PRIVATE); }
  static File carpeta(Context c) { File d = new File(c.getFilesDir(), "viajes"); d.mkdirs(); return d; }
  static void arrancar(Context c) {
    if (prefs(c).getString("mac", null) == null || !prefs(c).getBoolean("auto", true)) return;
    try { c.startForegroundService(new Intent(c, Grabador.class)); } catch (RuntimeException e) { prefs(c).edit().putString("error", e.toString()).apply(); }
  }

  @Override public IBinder onBind(Intent i) { return null; }
  @Override public int onStartCommand(Intent i, int f, int id) {
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("viaje", "Conexión con el auto", NotificationManager.IMPORTANCE_LOW));
    try { startForeground(1, aviso("Buscando el adaptador"), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE); }
    catch (RuntimeException e) { prefs(this).edit().putString("error", e.toString()).apply(); stopSelf(); return START_NOT_STICKY; }
    if (despierto == null) { despierto = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "foxio:mirar");
    despierto.setReferenceCounted(false); }
    if (hilo != null) { despierto.acquire(20000); synchronized (pulso) { toque = true; pulso.notifyAll(); } }
    if (hilo == null) { hilo = new Thread(this::correr, "grabador"); hilo.start(); }
    return START_STICKY;
  }
  @Override public void onDestroy() { Thread h = hilo; hilo = null; if (h != null) h.interrupt(); }

  private Notification aviso(String t) {
    PendingIntent abrir = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    return new Notification.Builder(this, "viaje").setSmallIcon(R.drawable.aviso).setContentTitle("Foxio Móvil").setContentText(t).setContentIntent(abrir).setOngoing(true).build();
  }
  private void decir(String t) { if (!t.equals(cartel)) { cartel = t; getSystemService(NotificationManager.class).notify(1, aviso(t)); } }

  private final Viaje.Sigue sigue = new Viaje.Sigue() {
    public boolean si() { return hilo == Thread.currentThread() && !Enlace.YO.pantalla() && Enlace.YO.conectado(); }
    public void dormir(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
    public long ahora() { return SystemClock.elapsedRealtime(); }
  };

  private void correr() {
    long visto = SystemClock.elapsedRealtime(); double base = 99; long intento = -60000, activo = 0; boolean estaba = false;
    while (hilo == Thread.currentThread() && !Thread.currentThread().isInterrupted()) {
      if (!Enlace.YO.conectado()) estaba = false;
      if (Enlace.YO.pantalla()) { visto = SystemClock.elapsedRealtime(); decir("Conectado con la app abierta"); sigue.dormir(1000); continue; }
      String mac = prefs(this).getString("mac", null);
      if (mac == null || !prefs(this).getBoolean("auto", true)) break;
      if (!Enlace.YO.conectado()) {
        decir("Buscando el adaptador");
        if (!Enlace.YO.abrir(this, mac, false, false, 20000) && !Enlace.YO.abrir(this, mac, false, true, 5 * 60000)) {
          if (SystemClock.elapsedRealtime() - visto > SIN_ADAPTADOR) break;
          sigue.dormir(5000); continue;
        }
      }
      visto = SystemClock.elapsedRealtime(); if (!estaba) { estaba = true; activo = visto; }
      despierto.acquire(30000);
      // El adaptador está siempre alimentado. Con el auto parado sólo se le pregunta la tensión, que no molesta al auto.
      decir("Adaptador conectado, esperando el motor");
      double v = Viaje.volts(Enlace.YO.pedir("ATRV", 2000));
      if (v > 0) base = Math.min(base, v);
      boolean marcha = v < 0 || v >= 13 || v - base >= 0.5;
      if (marcha && visto - intento > 60000 && sigue.si()) { if (viaje(mac)) { base = 99; activo = SystemClock.elapsedRealtime(); } intento = SystemClock.elapsedRealtime(); }
      if (SystemClock.elapsedRealtime() - activo < ATENTO) for (int i = 0; i < 20 && sigue.si(); i++) sigue.dormir(1000);
      else siesta();
    }
    if (hilo == Thread.currentThread()) { if (!Enlace.YO.pantalla()) Enlace.YO.cerrar(); hilo = null; stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); }
  }

  /** Auto estacionado cerca hace rato: deja dormir al teléfono y pide una alarma en un minuto. Con el teléfono quieto Android puede demorarla varios. */
  private void siesta() {
    PendingIntent p = PendingIntent.getForegroundService(this, 1, new Intent(this, Grabador.class), PendingIntent.FLAG_IMMUTABLE);
    synchronized (pulso) {
      toque = false;
      getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 60000, p);
      if (despierto.isHeld()) despierto.release();
      while (!toque && sigue.si()) try { pulso.wait(30000); } catch (InterruptedException e) { Thread.currentThread().interrupt(); return; }
    }
  }

  private boolean viaje(String mac) {
    long id = System.currentTimeMillis();
    File parcial = new File(carpeta(this), id + ".parcial"), fin = new File(carpeta(this), id + ".txt");
    PowerManager.WakeLock wl = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "foxio:viaje");
    wl.acquire(12 * 3600000L);
    boolean ok = false;
    try (Writer w = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(parcial), StandardCharsets.UTF_8))) {
      long[] ult = { 0 }; boolean[] error = { false };
      w.write(new JSONObject().put("id", id).put("mac", mac).put("nombre", prefs(this).getString("nombre", "Adaptador")) + "\n");
      Viaje.Salida s = (c, r) -> { try {
        w.write(System.currentTimeMillis() + "\t" + c + "\t" + r.trim().replaceAll("[\\r\\n]+", "|") + "\n");
        if (SystemClock.elapsedRealtime() - ult[0] > 2000) { ult[0] = SystemClock.elapsedRealtime(); w.flush(); }
      } catch (IOException e) { error[0] = true; } };
      if (Viaje.iniciar(Enlace.YO::pedir, s, sigue)) {
        ok = true; decir("Grabando el viaje");
        List<String> r = new ArrayList<>(), q = new ArrayList<>();
        try { JSONObject p = new JSONObject(prefs(this).getString("plan", "{}")); lista(p.optJSONArray("rapidos"), r); lista(p.optJSONArray("lentos"), q); } catch (JSONException e) { r.clear(); q.clear(); }
        if (r.isEmpty()) r.addAll(Arrays.asList(Viaje.BASE));
        Viaje.leer(Enlace.YO::pedir, s, sigue, r, q);
      }
      if (error[0]) prefs(this).edit().putString("error", "No se pudo escribir el viaje: puede faltar espacio").apply();
    } catch (IOException | JSONException e) { prefs(this).edit().putString("error", e.toString()).apply(); }
    finally { wl.release(); }
    if (ok) parcial.renameTo(fin); else parcial.delete();
    return ok;
  }
  static void lista(JSONArray a, List<String> l) { if (a != null) for (int i = 0; i < a.length(); i++) if (a.optString(i).matches("01([0-9A-F]{2}){1,6}")) l.add(a.optString(i)); }
}
