package com.foxio.movil;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.le.ScanResult;
import android.companion.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.*;
import android.os.*;
import android.provider.MediaStore;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.Pattern;
import org.json.*;

/** La misma interfaz de la PWA dentro de la app, más el puente Foxio.* para el adaptador, los viajes grabados y los archivos. */
@SuppressWarnings("deprecation")
public final class MainActivity extends Activity {
  private static final String HOST = "appassets.androidplatform.net"; // dominio reservado por Google para archivos locales
  private static final int ELEGIR = 1, ARCHIVO = 2;
  private static final Pattern NOMBRES = Pattern.compile("(?i).*(obd|v-?link|veepeak|elm|konnwei|carista).*");
  private WebView web;
  private ValueCallback<Uri[]> archivo;
  private boolean todos;
  private static long caida = -60000;
  private final ExecutorService ble = Executors.newSingleThreadExecutor();

  @SuppressLint("SetJavaScriptEnabled")
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    web = new WebView(this); web.setBackgroundColor(getColor(R.color.fondo)); setContentView(web);
    WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? local(r.getUrl().getPath()) : null; }
      // Los enlaces de afuera van al navegador: así ninguna otra página ve el puente
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (HOST.equals(r.getUrl().getHost())) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { /* sin app para ese enlace */ }
        return true;
      }
      // Si Android mata la parte que dibuja la página, se vuelve a abrir la pantalla: sin esto se cae la app entera, con el viaje que esté grabando
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
        long t = SystemClock.elapsedRealtime(); boolean seguido = t - caida < 60000; caida = t;
        if (v == web && !isFinishing()) { if (seguido) finish(); else recreate(); } // dos veces en un minuto: no insistir
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (archivo != null) archivo.onReceiveValue(null);
        archivo = cb;
        try { startActivityForResult(p.createIntent(), ARCHIVO); } catch (ActivityNotFoundException e) { archivo = null; return false; }
        return true;
      }
    });
    web.addJavascriptInterface(new Puente(), "Foxio");
    web.loadUrl("https://" + HOST + "/index.html");
  }
  private WebResourceResponse local(String path) {
    String f = path == null || path.equals("/") ? "index.html" : path.substring(1);
    String t = f.endsWith(".html") ? "text/html" : f.endsWith(".png") ? "image/png" : f.endsWith(".webmanifest") ? "application/manifest+json" : "application/octet-stream";
    try { return new WebResourceResponse(t, t.startsWith("text") ? "utf-8" : null, getAssets().open("www/" + f)); }
    catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0])); }
  }

  // Con la app a la vista, el adaptador es de la pantalla; al irse, del grabador.
  @Override protected void onStart() { super.onStart(); Enlace.YO.pantalla(true, oyente); js("window.__natVista&&__natVista(true)"); Presencia.observar(this); }
  @Override protected void onStop() {
    super.onStop(); js("window.__natVista&&__natVista(false)"); Enlace.YO.pantalla(false, null);
    if (checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED) Grabador.arrancar(this);
  }
  @Override protected void onDestroy() { ble.shutdown(); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { web.evaluateJavascript("window.__natAtras?__natAtras():false", (r) -> { if (!"true".equals(r)) moveTaskToBack(true); }); }

  private void js(String c) { runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(c, null); }); }
  private void resolver(int id, boolean ok, String v) { js("__natRes(" + id + "," + ok + "," + JSONObject.quote(v == null ? "" : v) + ")"); }
  private final Enlace.Oyente oyente = new Enlace.Oyente() {
    public void datos(String s) { js("window.__natDatos&&__natDatos(" + JSONObject.quote(s) + ")"); }
    public void corte() { js("window.__natCorte&&__natCorte()"); }
  };

  // ---- Elegir el adaptador, una sola vez, con la ventana de Android ----
  private int eligiendo;
  private void elegir() {
    AssociationRequest.Builder q = new AssociationRequest.Builder();
    BluetoothLeDeviceFilter.Builder f = new BluetoothLeDeviceFilter.Builder();
    if (!todos) f.setNamePattern(NOMBRES);
    getSystemService(CompanionDeviceManager.class).associate(q.addDeviceFilter(f.build()).build(), new CompanionDeviceManager.Callback() {
      @Override public void onDeviceFound(IntentSender s) { abrirVentana(s); }
      @Override public void onAssociationPending(IntentSender s) { abrirVentana(s); }
      @Override public void onFailure(CharSequence e) { resolver(eligiendo, false, "No se eligió ningún adaptador."); }
    }, new Handler(Looper.getMainLooper()));
  }
  private void abrirVentana(IntentSender s) {
    try { startIntentSenderForResult(s, ELEGIR, null, 0, 0, 0); } catch (IntentSender.SendIntentException e) { resolver(eligiendo, false, e.getMessage()); }
  }
  @Override public void onRequestPermissionsResult(int q, String[] p, int[] r) {
    if (checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED) elegir();
    else resolver(eligiendo, false, "Falta el permiso de dispositivos cercanos.");
  }
  @SuppressLint("MissingPermission")
  @Override protected void onActivityResult(int q, int res, Intent d) {
    super.onActivityResult(q, res, d);
    if (q == ARCHIVO) { if (archivo != null) archivo.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, d)); archivo = null; return; }
    if (q != ELEGIR) return;
    String mac = null, nombre = null;
    if (res == RESULT_OK && d != null) {
      Parcelable x = d.getParcelableExtra(CompanionDeviceManager.EXTRA_DEVICE);
      BluetoothDevice dev = x instanceof ScanResult ? ((ScanResult) x).getDevice() : x instanceof BluetoothDevice ? (BluetoothDevice) x : null;
      if (dev != null) { mac = dev.getAddress(); nombre = dev.getName(); }
      if (mac == null && Build.VERSION.SDK_INT >= 33) {
        AssociationInfo a = d.getParcelableExtra(CompanionDeviceManager.EXTRA_ASSOCIATION, AssociationInfo.class);
        if (a != null && a.getDeviceMacAddress() != null) { mac = a.getDeviceMacAddress().toString(); nombre = a.getDisplayName() == null ? null : a.getDisplayName().toString(); }
      }
    }
    if (mac == null) { resolver(eligiendo, false, "No se eligió ningún adaptador."); return; }
    Grabador.prefs(this).edit().putString("mac", mac.toUpperCase(Locale.ROOT)).putString("nombre", nombre == null ? "Adaptador" : nombre).remove("plan").apply();
    Presencia.observar(this);
    resolver(eligiendo, true, new Puente().adaptador());
  }

  final class Puente {
    @JavascriptInterface public String adaptador() {
      SharedPreferences p = Grabador.prefs(MainActivity.this); if (p.getString("mac", null) == null) return "";
      try { return new JSONObject().put("id", p.getString("mac", "")).put("name", p.getString("nombre", "Adaptador")).toString(); } catch (JSONException e) { return ""; }
    }
    @JavascriptInterface public String error() { return Grabador.prefs(MainActivity.this).getString("error", ""); }
    @JavascriptInterface public void elegir(int id, boolean ver) {
      runOnUiThread(() -> { eligiendo = id; todos = ver;
        List<String> p = new ArrayList<>(List.of(Manifest.permission.BLUETOOTH_CONNECT)); if (Build.VERSION.SDK_INT >= 33) p.add(Manifest.permission.POST_NOTIFICATIONS);
        if (checkSelfPermission(p.get(0)) == PackageManager.PERMISSION_GRANTED) MainActivity.this.elegir(); else requestPermissions(p.toArray(new String[0]), 1);
      });
    }
    @JavascriptInterface public void abrir(int id) {
      ble.execute(() -> { String m = Grabador.prefs(MainActivity.this).getString("mac", null);
        boolean ok = m != null && Enlace.YO.abrir(MainActivity.this, m, true, false, 15000);
        resolver(id, ok, ok ? "" : "no encuentro el adaptador cerca."); });
    }
    @JavascriptInterface public void escribir(int id, String s) { ble.execute(() -> { boolean ok = Enlace.YO.pantalla() && Enlace.YO.escribir(s); resolver(id, ok, ok ? "" : "se cortó la conexión"); }); }
    @JavascriptInterface public void cerrar() { ble.execute(() -> { if (Enlace.YO.pantalla()) Enlace.YO.cerrar(); }); }
    @JavascriptInterface public void plan(String j) { Grabador.prefs(MainActivity.this).edit().putString("plan", j).remove("error").apply(); }
    @JavascriptInterface public void auto(boolean si) { Grabador.prefs(MainActivity.this).edit().putBoolean("auto", si).apply(); }
    // Viajes grabados sin la pantalla. Un ".parcial" viejo es de un viaje que Android cortó: también sirve.
    @JavascriptInterface public String pendientes() {
      JSONArray a = new JSONArray(); File[] l = Grabador.carpeta(MainActivity.this).listFiles(); if (l == null) return "[]";
      Arrays.sort(l); for (File f : l) if (f.getName().endsWith(".txt") || System.currentTimeMillis() - f.lastModified() > 60000) a.put(f.getName());
      return a.toString();
    }
    private File uno(String n) { return n.matches("\\d+\\.(txt|parcial)") ? new File(Grabador.carpeta(MainActivity.this), n) : null; }
    @JavascriptInterface public String leer(String n) { File f = uno(n); try { return f == null ? "" : new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); } catch (IOException e) { return ""; } }
    @JavascriptInterface public void borrar(String n) { File f = uno(n); if (f != null) f.delete(); }
    /** Guarda un archivo de texto en Descargas. */
    @JavascriptInterface public boolean guardar(String nombre, String tipo, String texto) {
      ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.DISPLAY_NAME, nombre); v.put(MediaStore.Downloads.MIME_TYPE, tipo);
      Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (u == null) return false;
      try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(texto.getBytes(StandardCharsets.UTF_8)); return true; } catch (IOException | RuntimeException e) { return false; }
    }
  }
}
