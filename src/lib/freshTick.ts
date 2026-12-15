import { useEffect, useState } from "react";
import { supabase } from "./supabase";

/* Başka cihazda yapılanı göstermek için "tazele" sinyali.
   Artar: (1) yavaş ağda önce cihazdaki eski kayıt gösterildiyse, ağdan yenisi gelince;
   (2) uygulamaya/sekmeye geri dönülünce; (3) Supabase Realtime'dan bu tablolarda değişiklik gelince. */
const chans = new Map<string, { ch: ReturnType<typeof supabase.channel>; subs: Set<() => void> }>();
function onRemote(table: string, fn: () => void) {
  let e = chans.get(table);
  if (!e) {
    const subs = new Set<() => void>();
    const ch = supabase.channel("lumen-" + table)
      .on("postgres_changes", { event: "*", schema: "public", table }, () => subs.forEach((f) => f()))
      .subscribe();
    e = { ch, subs };
    chans.set(table, e);
  }
  e.subs.add(fn);
  return () => {
    const x = chans.get(table);
    if (!x) return;
    x.subs.delete(fn);
    if (!x.subs.size) { void supabase.removeChannel(x.ch); chans.delete(table); }
  };
}

export function useFreshTick(tables: string[]): number {
  const [tick, setTick] = useState(0);
  const key = tables.join(",");
  useEffect(() => {
    let t: number | null = null;
    const bump = () => { if (t) window.clearTimeout(t); t = window.setTimeout(() => { t = null; setTick((x) => x + 1); }, 800); };
    const fresh = (e: Event) => { if (tables.includes(String((e as CustomEvent<string>).detail))) bump(); };
    const vis = () => { if (document.visibilityState === "visible") bump(); };
    window.addEventListener("lumen-fresh", fresh);
    document.addEventListener("visibilitychange", vis);
    const offs = tables.map((tb) => onRemote(tb, bump));
    return () => {
      if (t) window.clearTimeout(t);
      window.removeEventListener("lumen-fresh", fresh);
      document.removeEventListener("visibilitychange", vis);
      offs.forEach((f) => f());
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return tick;
}
