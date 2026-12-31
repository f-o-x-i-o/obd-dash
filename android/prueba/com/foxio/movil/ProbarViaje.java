package com.foxio.movil;
import java.io.*;
import java.util.*;
/** Corre Viaje.java en una computadora contra el auto simulado de src/core.js. Lo lanza src/test_nativa.js. El tiempo es virtual. */
final class ProbarViaje {
  public static void main(String[] a) throws Exception {
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in)); PrintStream out = System.out; long[] t = { 0 };
    Viaje.Linea l = (c, ms) -> { try { t[0] += 120; out.println("?" + t[0] + " " + c); out.flush(); String r = in.readLine(); return r == null || r.equals("NULL") ? null : r.replace('|', '\n'); } catch (IOException e) { return null; } };
    Viaje.Sigue g = new Viaje.Sigue() { public boolean si() { return true; } public void dormir(long ms) { t[0] += ms; } public long ahora() { return t[0]; } };
    Viaje.Salida s = (c, r) -> out.println("=" + t[0] + "\t" + c + "\t" + r.trim().replaceAll("[\\r\\n]+", "|"));
    out.println("#" + Viaje.volts("12.4V") + " " + Viaje.volts("14.1") + " " + Viaje.volts("?") + " " + Viaje.volts(null));
    List<String> r = new ArrayList<>(a.length > 0 ? Arrays.asList(a[0].split(",")) : Arrays.asList(Viaje.BASE)), q = a.length > 1 && !a[1].isEmpty() ? Arrays.asList(a[1].split(",")) : new ArrayList<>();
    boolean ok = Viaje.iniciar(l, s, g); if (ok) Viaje.leer(l, s, g, r, q);
    out.println("#fin " + ok + " " + t[0]); out.flush();
  }
}
