import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { Icon } from "../components/Icon";
import { supabase } from "../lib/supabase";
import { AskDialog } from "../components/Dialog";
import { TodoSheet } from "./TodoSheet";
import { TodoMenu } from "./TodoMenu";
import { kazaToday, useKaza } from "../lib/kaza";
import { isZikir, zikirSum, pagesText, taskLine, readInfo, goalProgress, livePlace, skippedOf, pageName, lapGaps, type LinePart, confirmDeleteTodo, needsBookPages, ctxPages, goalLabel, goalMode, bumpProgress, bumpDay, doneOn, inToday, isDoneToday, isOverdue, isRecurring, payCtx, periodText, periodUnit, placeOf, skipPeriod, taskState, useTodos, type PageGoal, type Period, type TaskState, type TList, type Todo as T } from "../lib/todo";
import { useTP } from "../lib/taskPrefs";
import { rangeStartDoc, taskPageNav } from "../lib/taskNav";
import { ensureBookPages } from "../lib/bookPages";


export function Todo() {
  const { listId } = useParams();
  const nav = useNavigate();
  const { todos, lists, groups, err, reload, setTodos } = useTodos();
  useKaza(); // kaza sayıları değişince Günüm de yenilensin
  const [menu, setMenu] = useState(false);
  const [sp] = useSearchParams();
  const [sheet, setSheet] = useState(sp.get("ekle") === "tekrar");
  const [editT, setEditT] = useState<T | null>(null);
  const [ask, setAsk] = useState<null | "list" | "group">(null);
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const [overdueOpen, setOverdueOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [todoSettingsOpen, setTodoSettingsOpen] = useState(false);
  const [todoScale, setTodoScale] = useState(() => {
    try { return Number(localStorage.getItem("lumen.todo.textScale") ?? "0.9") || 0.9; } catch { return 1; }
  });
  useEffect(() => {
    try { localStorage.setItem("lumen.todo.textScale", String(todoScale)); } catch { /* yer yok */ }
  }, [todoScale]);
  const [info, setInfo] = useState<T | null>(null); // okuma bilgisi kartı
  const [act, setAct] = useState<T | null>(null); // görev menüsü: git / tamamla / düzenle / sil
  const delTask = async (t: T) => {
    if (!confirmDeleteTodo(t, todos.filter((x) => x.parent_todo_id === t.id).length)) return;
    setTodos((s) => s.filter((x) => x.id !== t.id && x.parent_todo_id !== t.id));
    const { error } = await supabase.from("todos").delete().eq("id", t.id);
    if (error) { window.alert("Silinemedi: " + error.message); void reload(); }
  };
  const [tp] = useTP();
  // bölümlü kitaplarda (Sözler…) toplam sayfa bir kez hesaplanır; düğmede okunan/toplam görünür
  const [bpTick, setBpTick] = useState(0);
  useEffect(() => {
    for (const t of todos) { const b = needsBookPages(t.page_goal); if (b) void ensureBookPages(b).then((r) => { if (r) setBpTick((x) => x + 1); }); }
  }, [todos]);
  const states = useMemo(() => new Map<string, TaskState>(todos.map((t) => [t.id, taskState(t, tp)])), [todos, tp, bpTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [missOpen, setMissOpen] = useState<boolean | null>(null);
  const [missExp, setMissExp] = useState<Record<string, boolean>>({});
  // payın sayfaları (sıralı)
  const scopeList = (g: PageGoal) => (g.pages?.length ? [...g.pages].sort((x, y) => x - y) : g.from != null && g.to != null ? Array.from({ length: Math.abs(g.to - g.from) + 1 }, (_, i) => Math.min(g.from!, g.to!) + i) : []);
  // görevi aç: sırayla okuda görevin kendi yeri; payda o dönemin okunmamış ilk sayfası (periodA: kaçan dönem)
  const goRef = async (t: T, periodA?: string) => {
    const pl = placeOf(t);
    const g = t.page_goal;
    const st = states.get(t.id);
    if (g && pl?.docId && st) {
      if (goalMode(g) === "pay") {
        const ctx = periodA ? payCtx(t, periodA) : st.ctx;
        const read = ctxPages(g, ctx);
        const all = scopeList(g);
        const p = all.find((x) => !read.has(x)) ?? all[0];
        // "burada kaldım" ile kaydedilen yer bu payın okunmamış bir sayfasındaysa oradan, işaretli kelimeyle açılır
        const tp0 = t.place;
        if (tp0?.node_id && tp0.page != null && all.includes(tp0.page) && !read.has(tp0.page)) {
          nav(`/kutuphane/${tp0.doc_id}`, { state: { nid: tp0.node_id, word: tp0.word ?? undefined, taskId: t.id, ctx } });
          return;
        }
        const r = p != null ? await rangeStartDoc({ ...g, from: p, pages: undefined }, pl.docId).catch(() => null) : null;
        nav(`/kutuphane/${r?.docId ?? pl.docId}`, { state: { taskId: t.id, ctx, startPage: p } });
        return;
      }
      nav(`/kutuphane/${pl.docId}`, { state: { nid: pl.nodeId, word: t.place?.word ?? undefined, taskId: t.id, ctx: st.ctx, startPage: t.place?.page ?? undefined } });
      return;
    }
    if (pl?.docId) nav(`/kutuphane/${pl.docId}`, { state: { nid: pl.nodeId, taskId: t.id } }); else if (t.related_library_item_id) nav(`/kutuphane/${t.related_library_item_id}`);
  };

  /** görevin belli bir sayfasını aç (atlanan sayfaya dönüş) */
  const goPage = async (t: T, p: number, ctx?: string) => {
    const st = states.get(t.id);
    const r = await taskPageNav(t, p, ctx ?? st?.ctx ?? `todo:${t.id}`);
    if (r) nav(r.to, { state: r.state });
  };

  const listOf = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);
  const kids = useMemo(() => {
    const m = new Map<string, T[]>();
    for (const t of todos) if (t.parent_todo_id) m.set(t.parent_todo_id, [...(m.get(t.parent_todo_id) ?? []), t]);
    return m;
  }, [todos]);

  const current: TList | undefined = listId ? listOf.get(listId) : undefined;
  const today = todos.filter(inToday);
  // "Bitince başa dön (tur)" görevleri hiç bitmez: bugünkü hedef dolsa da görevlerde kalır (tikli, en altta)
  // tekrarlı görev: günlük hedef tutunca sadece tik konur; kitaplıysa kitap (ya da tur) bitmeden geçmişe düşmez
  const keepOpen = (t: T) => {
    const g = t.page_goal;
    if (t.is_completed) return false;
    // tekrarlı görev bugün yapılınca sadece tik alır, tamamlananlara düşmez
    if (!g) return isRecurring(t);
    if (g.loop) return true;
    // her gün/hafta/ay yeniden paylaşılan aralık: dönemin payı bitince sadece tik alır, görev sürer
    if (goalMode(g) === "pay" && g.every && g.every !== "range") return true;
    if (!isRecurring(t)) return false;
    const st = states.get(t.id);
    return !st || livePlace(g, st.ctx) !== "done";
  };
  // aynı isimli görevler (ör. iki ayrı Cevşen-i Kebîr): başlığın yanında sayfa aralığı gösterilir
  const titleN = new Map<string, number>();
  for (const t of todos) { const k = t.title.trim().toLocaleLowerCase("tr"); titleN.set(k, (titleN.get(k) ?? 0) + 1); }
  const scopeTag = (t: T): string => {
    const g = t.page_goal;
    if (!g || (titleN.get(t.title.trim().toLocaleLowerCase("tr")) ?? 0) < 2) return "";
    const r = g.pages?.length ? pagesText(g.pages) : g.from != null && g.to != null ? (g.from === g.to ? String(g.from) : `${Math.min(g.from, g.to)}–${Math.max(g.from, g.to)}`) : "";
    if (!r) return "";
    const u = !g.unit || g.unit === "sayfa" ? "s." : g.unit;
    return `${u} ${r}`;
  };
  const activeToday = today.filter((t) => !isDoneToday(t) || keepOpen(t));
  const completedToday = today.filter((t) => isDoneToday(t) && !keepOpen(t));
  const overdue = activeToday.filter(isOverdue);
  const normalToday = activeToday.filter((t) => !isOverdue(t)).sort((a, b) => Number(isDoneToday(a)) - Number(isDoneToday(b)));
  const doneCount = today.filter(isDoneToday).length;

  const listTodos = listId ? todos.filter((t) => t.list_id === listId && !t.parent_todo_id) : [];
  const listActive = listTodos.filter((t) => !t.is_completed);
  const listDone = listTodos.filter((t) => t.is_completed);

  const circle = async (t: T) => {
    if (t.kind === "kaza" || t.kind === "kaza_oruc") { nav("/namaz/kaza"); return; }
    if (t.page_goal && !t.is_completed) { void goRef(t); return; } // okuma hedefi: okudukça dolar
    if (!t.page_goal && t.reading_ref?.doc_id && t.per_day > 1 && !isDoneToday(t)) { void goRef(t); return; } // zikir görevi: sayaçta saydıkça dolar
    if (isRecurring(t)) {
      // günde N kez: her dokunuş +1; doluysa sıfırla
      const progress = await bumpProgress(t, isDoneToday(t) ? -doneOn(t) : 1);
      setTodos((s) => s.map((x) => (x.id === t.id ? { ...x, progress } : x)));
      return;
    }
    const done = !t.is_completed;
    setTodos((s) => s.map((x) => (x.id === t.id ? { ...x, is_completed: done, completed_at: done ? new Date().toISOString() : null } : x)));
    await supabase.from("todos").update({ is_completed: done, completed_at: done ? new Date().toISOString() : null }).eq("id", t.id);
  };

  const Row = ({ t }: { t: T }) => {
    const l = t.list_id ? listOf.get(t.list_id) : undefined;
    const kz = t.kind === "kaza" || t.kind === "kaza_oruc";
    const pl = placeOf(t);
    const g = t.page_goal;
    const s = states.get(t.id);
    const mode = g ? goalMode(g) : null;
    // düğme: sırayla okuda turdaki/kapsamdaki yer (67/100), payda dönemin ilerlemesi
    let btn = "", barV = 0, barMax = 1;
    // zikir görevi: düğmede şu anki turun sayısı (tur dolunca sayaç baştan başlar)
    if (!g && t.reading_ref?.doc_id && isRecurring(t) && t.per_day > 1) { const tot = doneOn(t); btn = `${Math.max(0, tot) % t.per_day}/${t.per_day}`; barV = Math.max(0, tot) % t.per_day; barMax = t.per_day; }
    else if (isZikir(t)) { const tot = Math.min(zikirSum(t), t.per_day); btn = `${tot}/${t.per_day}`; barV = tot; barMax = t.per_day; } // bir kez yapılacak zikir
    if (g && s) {
      if (mode === "seq") {
        if (s.total) { btn = `${s.lapRead}/${s.total}`; barV = s.lapRead; barMax = s.total; }
        else if (g.n) { btn = `${s.got}/${s.target}`; barV = s.got; barMax = s.target; }
      } else { btn = `${s.lapRead}/${s.total}`; barV = s.lapRead; barMax = s.total; }
    }
    // ikinci satır: ① / ↻ · bugün okunan · tur · kaldığın yer (aralık) · ne zamana kadar · liste
    const line: LinePart[] = kz && t.plan ? [{ t: `Bugün ${kazaToday(t.kind === "kaza" ? "namaz" : "oruc")} / ${t.plan.daily}${t.kind === "kaza" ? " vakit" : " gün"}` }]
      : taskLine(t, s, pl, current ? undefined : l?.title);
    const sub = line.length > 0;
    const done = isDoneToday(t);
    const per = Math.max(1, t.per_day);
    const cnt = isRecurring(t) ? doneOn(t) : 0;
    const sub2 = kids.get(t.id) ?? [];
    return (
      <div className="tcard">
        <div className="trow2">
          <button className={"tcircle" + (done ? " on" : "")} onClick={() => void circle(t)} aria-label="Tamamla">{done ? <Icon name="check" size={16} /> : null}</button>
          <div className="tmain" onClick={() => setAct(t)}>
            <div className="ttopline">
              <div className={"ttitle2" + (done && !keepOpen(t) ? " done" : "")} style={{ fontSize: `${17 * todoScale}px` }}>{t.title}{scopeTag(t) && <span className="tscope"> · {scopeTag(t)}</span>}</div>
              {isRecurring(t) && per > 1 && !btn && <div className="tcount" style={{ fontSize: `${15 * todoScale}px` }}>{cnt}/{per}</div>}
            </div>
            {sub && <div className="tsub" style={{ fontSize: `${13 * todoScale}px` }}>{line.map((x, i) => <span key={i} className={x.skip != null ? undefined : x.warn ? "warn" : x.ok ? "ok" : undefined} data-skip={x.skip != null ? "" : undefined}
              onClick={x.skip != null ? (e) => { e.stopPropagation(); void goPage(t, x.skip!, x.skipCtx); } : undefined}>{i ? " · " : ""}{x.t}</span>)}</div>}
          </div>
          {(pl || t.related_library_item_id) && !kz && (
            <div className="tside">
              <button className="devam sm" onClick={() => void goRef(t)}>{btn || (pl?.live ? "Devam" : "Git")}</button>
              {(() => { const ri = readInfo(t); return (
                <button className={"tinfo" + (ri.stale ? " stale" : "")} onClick={() => setInfo(t)} aria-label="Okuma bilgisi">i</button>
              ); })()}
            </div>
          )}
        </div>
        {(g || btn) && barMax > 0 && btn ? <div className="tbar"><i style={{ width: `${Math.min(100, (barV / Math.max(1, barMax)) * 100)}%` }} /></div>
          : isRecurring(t) && per > 1 && <div className="tbar"><i style={{ width: `${Math.min(100, (cnt / per) * 100)}%` }} /></div>}
        {sub2.map((c) => (
          <div key={c.id} className="trow2 subrow">
            <button className={"tcircle small" + (c.is_completed ? " on" : "")} onClick={() => void circle(c)}>{c.is_completed ? <Icon name="check" size={12} /> : null}</button>
            <div className={"tmain" + (c.is_completed ? " done" : "")}>{c.title}</div>
          </div>
        ))}
      </div>
    );
  };

  // ── Zorunlu görevlerin tamamlanmamış dönemleri ──
  const missedTasks = todos.filter((t) => !t.parent_todo_id && (states.get(t.id)?.missed.length ?? 0) > 0);
  const missedCount = missedTasks.reduce((n, t) => n + (states.get(t.id)?.missed.length ?? 0), 0);
  const left = (p: Period) => p.need - p.got;
  const skip = async (t: T, p: Period) => {
    if (!window.confirm(`“${t.title}” · ${periodText(p)} atlansın mı? Geçmişte “atlandı” olarak kalır.`)) return;
    await skipPeriod(t, p.a); void reload();
  };
  const PeriodLine = ({ t, p, title }: { t: T; p: Period; title?: boolean }) => {
    const g = t.page_goal;
    return (
      <div className="mline">
        <div className="mmain">
          {title && <div className="mtitle">{t.title}</div>}
          <div className="msub">{periodText(p)}{g && goalMode(g) === "pay" ? ` · ${goalLabel({ ...g, every: undefined })}` : ""}</div>
          <div className="mbar"><i style={{ width: `${(p.got / p.need) * 100}%` }} /></div>
          <div className="mleft">{p.got}/{p.need} · {left(p)} {g?.unit ?? (g ? "sayfa" : "kez")} kaldı</div>
        </div>
        {g ? <button className="devam sm" onClick={() => void goRef(t, g && goalMode(g) === "pay" ? p.a : undefined)}>Devam</button>
          : <button className="devam sm" onClick={async () => { await bumpDay(t, p.a, 1); void reload(); }}>Yaptım</button>}
        {tp.allowSkip && <button className="mskip" onClick={() => void skip(t, p)}>Atla</button>}
      </div>
    );
  };
  const MissedSection = () => {
    if (!missedTasks.length) return null;
    const open = missOpen ?? tp.missedOpen;
    return (
      <>
        <button className="sec late" onClick={() => setMissOpen(!open)}>
          <span>TAMAMLANMAMIŞ · {missedCount}</span>
          <Icon name={open ? "chevdown" : "chevron"} size={18} />
        </button>
        {open && missedTasks.map((t) => {
          const ms = states.get(t.id)!.missed;
          if (tp.missedGroup === "ayri") return ms.map((p) => <div key={t.id + p.a} className="tcard missed"><PeriodLine t={t} p={p} title /></div>);
          const total = ms.reduce((n, p) => n + left(p), 0);
          const ex = missExp[t.id];
          return (
            <div key={t.id} className="tcard missed">
              <div className="mline">
                <div className="mmain" onClick={() => setMissExp({ ...missExp, [t.id]: !ex })}>
                  <div className="mtitle">{t.title}</div>
                  <div className="msub">{ms.length > 1 ? `${ms.length} ${periodUnit(t) === "week" ? "hafta" : periodUnit(t) === "month" ? "ay" : "gün"} · ` : periodText(ms[0]) + " · "}{total} {t.page_goal?.unit ?? (t.page_goal ? "sayfa" : "kez")} kaldı</div>
                </div>
                {t.page_goal ? <button className="devam sm" onClick={() => void goRef(t, goalMode(t.page_goal!) === "pay" ? ms[0].a : undefined)}>Devam</button> : null}
                <button className="tmore" onClick={() => setMissExp({ ...missExp, [t.id]: !ex })} aria-label="Dönemleri göster"><Icon name={ex ? "chevdown" : "chevron"} size={18} /></button>
              </div>
              {ex && ms.map((p) => <PeriodLine key={p.a} t={t} p={p} />)}
            </div>
          );
        })}
      </>
    );
  };

  const Section = ({ id, title, items }: { id: string; title: string; items: T[] }) => {
    if (!items.length) return null;
    const closed = fold[id];
    return (
      <>
        <button className="sec" onClick={() => setFold({ ...fold, [id]: !closed })}>
          <span>{title}</span>
          <Icon name={closed ? "chevron" : "chevdown"} size={18} />
        </button>
        {!closed && (() => {
          // önce tekrarlılar, sonra ince bir ayraçla tek seferlikler (sıra kendi içinde korunur)
          const rep = items.filter(isRecurring), once = items.filter((t) => !isRecurring(t));
          return (
            <>
              {rep.map((t) => <Row key={t.id} t={t} />)}
              {rep.length > 0 && once.length > 0 && <div className="subsep"><span>tek seferlik</span></div>}
              {once.map((t) => <Row key={t.id} t={t} />)}
            </>
          );
        })()}
      </>
    );
  };

  const title = current ? current.title : "Günüm";
  const groupTitle = current?.group_id ? groups.find((g) => g.id === current.group_id)?.title : undefined;
  const subtitle = current
    ? `${groupTitle ?? "Liste"} · ${listActive.length} görev`
    : `${new Date().toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })} · ${doneCount} / ${today.length} tamamlandı`;

  const addList = async (name: string) => { await supabase.from("todo_lists").insert({ title: name }); void reload(); };
  const addGroup = async (name: string) => { await supabase.from("todo_groups").insert({ title: name }); void reload(); };

  return (
    <div className="todo-page">
      <PageHeader
        title={title}
        subtitle={subtitle}
        right={<div className="todo-head-actions">
          <button className="iconbtn" onClick={() => setTodoSettingsOpen((v) => !v)} aria-label="Görev ayarları"><Icon name="sliders" size={24} /></button>
          <button className="iconbtn" onClick={() => setMenu(true)} aria-label="Liste menüsü"><Icon name="dots" size={26} /></button>
        </div>}
      />
      {todoSettingsOpen && <div className="todo-settings">
        <span><Icon name="sliders" size={17} /> Yazı boyutu</span>
        <button onClick={() => setTodoScale((s) => Math.max(0.55, Number((s - 0.1).toFixed(2))))} aria-label="Yazıları küçült">A−</button>
        <b>%{Math.round(todoScale * 100)}</b>
        <button onClick={() => setTodoScale((s) => Math.min(1.25, Number((s + 0.1).toFixed(2))))} aria-label="Yazıları büyüt">A+</button>
      </div>}
      {!current && <div className="gbar"><i style={{ width: `${today.length ? (doneCount / today.length) * 100 : 0}%` }} /></div>}
      {err && <p className="error" style={{ padding: "0 16px" }}>{err}</p>}

      {!current ? (
        <>
          <MissedSection />
          {overdue.length > 0 && (
            <>
              <button className="sec late" onClick={() => setOverdueOpen(!overdueOpen)}>
                <span>TARİHİ GEÇENLER · {overdue.length}</span>
                <Icon name={overdueOpen ? "chevdown" : "chevron"} size={18} />
              </button>
              {overdueOpen && overdue.map((t) => <Row key={t.id} t={t} />)}
            </>
          )}
          <Section id="kut" title="KÜTÜPHANE" items={normalToday.filter((t) => !!(t.page_goal || t.bookmark_id || t.reading_ref || t.related_library_item_id) && !t.kind.startsWith("kaza"))} />
          <Section id="nova" title="NOVA" items={normalToday.filter((t) => t.kind === "nova")} />
          <Section id="namaz" title="NAMAZ" items={normalToday.filter((t) => t.kind === "kaza" || t.kind === "kaza_oruc")} />
          <Section id="diger" title="DİĞER" items={normalToday.filter((t) => !(t.page_goal || t.bookmark_id || t.reading_ref || t.related_library_item_id) && !["nova", "kaza", "kaza_oruc"].includes(t.kind))} />
          {completedToday.length > 0 && (
            <>
              <button className="sec completed" onClick={() => setDoneOpen(!doneOpen)}>
                <span>TAMAMLANANLAR · {completedToday.length}</span>
                <Icon name={doneOpen ? "chevdown" : "chevron"} size={18} />
              </button>
              {doneOpen && completedToday.map((t) => <Row key={t.id} t={t} />)}
            </>
          )}
          {today.length === 0 && <p className="muted" style={{ padding: "24px 20px", textAlign: "center" }}>Bugün için görev yok. Sağ alttaki + ile ekleyebilirsin.</p>}
        </>
      ) : (
        <>
          {listActive.map((t) => <Row key={t.id} t={t} />)}
          {listActive.length === 0 && <p className="muted" style={{ padding: "24px 20px", textAlign: "center" }}>Bu listede görev yok.</p>}
          {listDone.length > 0 && (
            <>
              <button className="sec" onClick={() => setDoneOpen(!doneOpen)}>
                <span>Tamamlananlar · {listDone.length}</span>
                <Icon name={doneOpen ? "chevdown" : "chevron"} size={18} />
              </button>
              {doneOpen && listDone.map((t) => <Row key={t.id} t={t} />)}
            </>
          )}
        </>
      )}
      <div style={{ height: 110 }} />
      <button className="fab" onClick={() => setSheet(true)} aria-label="Görev ekle"><Icon name="plus" size={30} /></button>

      <TodoMenu
        open={menu}
        onClose={() => setMenu(false)}
        todos={todos}
        lists={lists}
        groups={groups}
        activeListId={listId}
        onNewList={() => { setMenu(false); setAsk("list"); }}
        onNewGroup={() => { setMenu(false); setAsk("group"); }}
      />
      {sheet && <TodoSheet lists={lists} groups={groups} defaultListId={listId ?? null} onClose={() => setSheet(false)} onSaved={() => { setSheet(false); void reload(); }} />}
      {editT && <TodoSheet edit={editT} lists={lists} groups={groups} defaultListId={null} onClose={() => setEditT(null)} onSaved={() => { setEditT(null); void reload(); }} />}
      {info && (() => {
        const ri = readInfo(info);
        const AYL = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
        const GN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
        const dt = (d: string, long = false) => { const x = new Date(d + "T12:00:00"); return `${x.getDate()} ${AYL[x.getMonth()]}${long ? " " + GN[x.getDay()] : ""}`; };
        const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" }) : "");
        const ago = ri.daysSince == null ? "" : ri.daysSince === 0 ? "bugün" : ri.daysSince === 1 ? "dün" : `${ri.daysSince} gün önce`;
        return (
          <>
            <div className="scrim show" style={{ zIndex: 40 }} onClick={() => setInfo(null)} />
            <div className="sheet infosheet" role="dialog" aria-label={`${info.title} okuma bilgisi`}>
              <div className="grab" />
              <h3>{info.title}</h3>
              <div className={"inlast" + (ri.stale ? " stale" : "")}>
                {ri.lastDay ? <><b>En son:</b> {dt(ri.lastDay, true)}{ri.lastAt ? `, ${hm(ri.lastAt)}` : ""} · {ago}</> : <b>Henüz okunmadı</b>}
              </div>
              {ri.days.length > 0 && (
                <div className="inlist">
                  <div className="muted small">Son {ri.days.length} okuma günü</div>
                  {ri.days.map((d) => (
                    <div key={d.day} className="inrow"><span>{dt(d.day)}{d.paid?.length ? <small className="muted"> · {d.paid.map((x) => dt(x)).join(", ")} payı</small> : null}</span><span>{ri.zikir ? `${d.n} çekim${info.per_day > 1 && d.n >= info.per_day ? ` · ${Math.floor(d.n / info.per_day)} tur` : ""}` : `${d.n} ${ri.unit}`}</span><span className="muted">{hm(d.at)}</span></div>
                  ))}
                </div>
              )}
              <div className="inmeta">
                {ri.longestGap && <div><b>En uzun ara:</b> {ri.longestGap.n} gün ({dt(ri.longestGap.a)} – {dt(ri.longestGap.b)})</div>}
                <div><b>Bu ay:</b> {ri.monthN} {ri.unit}, {ri.monthDays} gün</div>
                <div><b>Toplam:</b> {ri.allDays} gün okuma{info.page_goal ? ` · ${goalProgress(info)} ${ri.unit}` : ""}</div>
                {ri.startDay && <div><b>Başladığın gün:</b> {dt(ri.startDay)}</div>}
              </div>
            </div>
          </>
        );
      })()}
      {act && (
        <>
          <div className="scrim show" style={{ zIndex: 40 }} onClick={() => setAct(null)} />
          <div className="sheet actsheet" role="dialog" aria-label={act.title}>
            <div className="grab" />
            <div className="sheethead"><h2 style={{ fontSize: 18 }}>{act.title}</h2><button className="iconbtn" onClick={() => setAct(null)} aria-label="Kapat"><Icon name="close" size={22} /></button></div>
            {(() => { const pl = placeOf(act); return pl && <div className="posbox"><Icon name="bookmark" size={18} /><div><b>{[pl.section, pl.book].filter(Boolean).join(" · ")}</b><b>{pl.live ? "Kaldığın yer: " : ""}{pl.label}</b>{pl.quote && <span>“{pl.quote.slice(0, 140)}”</span>}</div></div>; })()}
            <div className="card" style={{ padding: 0, marginTop: 12 }}>
              {(placeOf(act) || act.related_library_item_id) && !act.kind.startsWith("kaza") && <button className="rowbtn" onClick={() => { const t = act; setAct(null); void goRef(t); }}><Icon name="library" size={20} /> {placeOf(act)?.live ? "Kaldığım yere git" : placeOf(act) ? "Kitaptaki yere git" : "Kitaba git"}</button>}
              {(() => {
                const g = act.page_goal, st = states.get(act.id);
                const sk = g && st && placeOf(act)?.docId ? skippedOf(g, st.ctx) : [];
                const gaps = lapGaps(act).filter((x) => x.missing.length);
                if (!sk.length && !gaps.length) return null;
                return (
                  <div className="skiplist">
                    {gaps.map((x) => (
                      <button key={x.n} className="rowbtn" onClick={() => { const t = act; setAct(null); void goPage(t, x.missing[0], x.ctx); }}>
                        <span style={{ color: "#e8912d" }}>⚠ {x.n}. tur · {x.missing.length} eksik: {x.missing.slice(0, 4).map((p) => pageName(g!, p)).join(", ")}{x.missing.length > 4 ? "…" : ""}</span> <span className="kzgo">›</span>
                      </button>
                    ))}
                    {sk.length > 0 && <>
                    <div className="skiph">⚠ Bu turda atlananlar ({sk.length})</div>
                    {sk.slice(0, 30).map((p) => <button key={p} className="rowbtn" onClick={() => { const t = act; setAct(null); void goPage(t, p); }}>{pageName(g!, p)} <span className="kzgo">›</span></button>)}
                    {sk.length > 30 && <div className="muted small" style={{ padding: "4px 12px" }}>… ve {sk.length - 30} sayfa daha</div>}
                    </>}
                  </div>
                );
              })()}
              {act.kind.startsWith("kaza") && <button className="rowbtn" onClick={() => { setAct(null); nav("/namaz/kaza"); }}><Icon name="calendar" size={20} /> Kaza sayfasına git</button>}
              <button className="rowbtn" onClick={() => { const t = act; setAct(null); void circle(t); }}><Icon name="check" size={20} /> {isRecurring(act) && Math.max(1, act.per_day) > 1 ? `+1 (bugün ${doneOn(act)}/${act.per_day})` : isDoneToday(act) ? "Tamamlanmadı yap" : "Tamamlandı"}</button>
              {!act.kind.startsWith("kaza") && <button className="rowbtn" onClick={() => { const t = act; setAct(null); setEditT(t); }}><Icon name="pencil" size={20} /> Düzenle</button>}
              <button className="rowbtn" onClick={() => { const t = act; setAct(null); nav(`/yapilacaklar/g/${t.id}`); }}><Icon name="dots" size={20} /> Ayrıntılar</button>
              <button className="rowbtn danger" onClick={() => { const t = act; setAct(null); void delTask(t); }}><Icon name="close" size={20} /> Sil</button>
            </div>
            {placeOf(act)?.live && <p className="muted small" style={{ margin: "10px 2px 0" }}>Okurken ayracı taşıdıkça bu görev de yeni yeri gösterir.</p>}
          </div>
        </>
      )}
      {ask && <AskDialog title={ask === "list" ? "Yeni liste" : "Yeni grup"} placeholder="Ad" onClose={() => setAsk(null)} onSubmit={(v) => void (ask === "list" ? addList(v) : addGroup(v))} />}
    </div>
  );
}
