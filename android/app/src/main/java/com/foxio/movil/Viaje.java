package com.foxio.movil;

import java.util.*;
import java.util.regex.*;

/**
 * Graba un viaje sin la pantalla: decide cuándo hay motor en marcha, pregunta y guarda las respuestas crudas.
 * No interpreta nada más: la conversión a km/h, °C, etc. la hace index.html al abrir la app, con el mismo código de siempre.
 * No depende de Android, para poder probarlo en una computadora.
 */
final class Viaje {
  interface Linea { String pedir(String cmd, long ms); }           // null = sin conexión, sin respuesta o la pantalla tomó el adaptador
  interface Salida { void linea(String cmd, String resp); }
  interface Sigue { boolean si(); void dormir(long ms); long ahora(); }

  /** Sin un plan de la app: datos que informa casi cualquier auto. */
  static final String[] BASE = { "010C", "010D", "010B", "0110", "0111", "0104", "0106", "0107", "0105", "010F", "0142" };
  static final long PARADO = 20000;
  private static final Pattern VOLT = Pattern.compile("(\\d{1,2}\\.\\d)\\s*V?");

  /** Tensión de la batería según el adaptador, o -1. Con el motor en marcha carga el alternador y sube. */
  static double volts(String r) {
    if (r == null) return -1;
    Matcher m = VOLT.matcher(r); if (!m.find()) return -1;
    double v = Double.parseDouble(m.group(1)); return v < 6 || v > 18 ? -1 : v;
  }
  static boolean responde(String cmd, String r) {
    if (r == null) return false;
    String x = r.replaceAll("\\s", "").toUpperCase(Locale.ROOT);
    return x.contains("4" + cmd.substring(1, 4).toUpperCase(Locale.ROOT)) || cmd.length() > 4 && x.contains("41") && !x.contains("NODATA");
  }

  /** Prepara el adaptador. Devuelve false si el auto no contesta. */
  static boolean iniciar(Linea l, Salida s, Sigue g) {
    l.pedir("ATZ", 4000); g.dormir(600);
    for (String c : new String[] { "ATE0", "ATL0", "ATS0", "ATH1", "ATAT1", "ATSP0" }) if (l.pedir(c, 1500) == null) return false;
    String r = l.pedir("0100", 12000);
    if (!responde("0100", r)) return false;
    String p = l.pedir("ATDPN", 1500);
    s.linea("ATDPN", p == null ? "" : p);
    s.linea("0100", r);
    String x = r.toUpperCase(Locale.ROOT), fun = x.contains("7E8") ? "7DF" : x.contains("18DAF110") ? "DB33F1" : null, fis = "7DF".equals(fun) ? "7E0" : "DA10F1";
    // Igual que la app: lo estándar va por dirección funcional, el modo 22 por dirección física
    if (fun != null) l.pedir("ATSH" + fun, 1500);
    String v = l.pedir("0902", 4000);
    if (v != null) s.linea("0902", v);
    if (fun != null && (v == null || !v.replaceAll("\\s", "").contains("4902"))) {
      l.pedir("ATSH" + fis, 1500);
      v = l.pedir("22F190", 4000); if (v != null) s.linea("22F190", v);
      l.pedir("ATSH" + fun, 1500);
    }
    return true;
  }

  /** Lee hasta que el auto deja de contestar 20 s, se corta la conexión o la pantalla toma el adaptador. */
  static void leer(Linea l, Salida s, Sigue g, List<String> rapidos, List<String> lentos) {
    List<String> r = new ArrayList<>(rapidos), q = new ArrayList<>(lentos);
    Map<String, Integer> mal = new HashMap<>();
    long bien = g.ahora(), ult = 0; int iq = 0;
    while (g.si()) {
      List<String> t = new ArrayList<>(r);
      if (!q.isEmpty() && (g.ahora() - ult > 1000 || t.isEmpty())) { t.add(q.get(iq++ % q.size())); ult = g.ahora(); }
      if (t.isEmpty()) return;
      boolean alguno = false;
      for (String c : t) {
        if (!g.si()) return;
        String x = l.pedir(c, 2500);
        if (responde(c, x)) { s.linea(c, x); bien = g.ahora(); alguno = true; mal.remove(c); }
        else mal.merge(c, 1, Integer::sum);
      }
      // Un dato que este auto no informa se deja de pedir, pero sólo si los demás contestan
      if (alguno) { r.removeIf((c) -> mal.getOrDefault(c, 0) >= 5); q.removeIf((c) -> mal.getOrDefault(c, 0) >= 5); }
      else { if (g.ahora() - bien > PARADO) return; g.dormir(500); }
    }
  }
}
