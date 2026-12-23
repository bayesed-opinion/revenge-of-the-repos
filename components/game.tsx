"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Sound } from "@/lib/game/audio";
import { drawPoster } from "@/lib/game/card";
import { Fight, type Result } from "@/lib/game/fight";
import type { Fonts } from "@/lib/game/lettering";
import type { Fighter } from "@/lib/types";
import { Card } from "./card";
import { Reveal } from "./reveal";

const PROBLEMS: Record<string, string> = {
  not_found: "GitHub has no user with that name.",
  busy: "Too many fights right now. Try again in a few minutes.",
  setup: "This site isn't connected to GitHub yet.",
  upstream: "GitHub didn't answer. Try again.",
};
type Screen = "title" | "reveal" | "fight" | "result" | "versus" | "duel" | "verdict";
type Props = { year: number; sample: string; extra: Fighter; login?: string; challenger?: string };

const tidy = (raw: string) => {
  const login = raw.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0];
  return /^[a-z\d][a-z\d_-]{0,38}$/i.test(login) ? login : null;
};

export function Game({ year, sample, extra, login, challenger }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const fight = useRef<Fight | null>(null);
  const sound = useRef<Sound | null>(null);
  const [fonts, setFonts] = useState<Fonts>({ big: "sans-serif", ui: "sans-serif" });
  const [screen, setScreen] = useState<Screen>("title");
  const [name, setName] = useState(login && login !== sample ? login : "");
  const [target, setTarget] = useState("");
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);
  const [who, setWho] = useState<Fighter | null>(null);
  const [rival, setRival] = useState<Fighter | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [story, setStory] = useState<Result | null>(null);
  const [down, setDown] = useState(false);
  const [muted, setMuted] = useState(false);
  const [note, setNote] = useState("");

  const stage = useCallback((next: Fight) => {
    const css = getComputedStyle(document.documentElement);
    next.fonts = { big: css.getPropertyValue("--big") || "sans-serif", ui: css.getPropertyValue("--ui") || "sans-serif" };
    next.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setFonts(next.fonts);
    fight.current = next;
  }, []);

  // One loop draws whichever scene is current.
  useEffect(() => {
    sound.current = new Sound();
    stage(new Fight(extra, "attract", null, Math.random, true));
    const el = canvas.current!, c = el.getContext("2d", { alpha: false })!;
    let frame = 0, last = performance.now(), W = 0, H = 0;
    const fit = () => {
      const k = Math.min(devicePixelRatio || 1, 2);
      W = el.clientWidth;
      H = el.clientHeight;
      el.width = Math.round(W * k);
      el.height = Math.round(H * k);
      c.setTransform(k, 0, 0, k, 0, 0);
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    fit();
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const f = fight.current;
      if (!f || !W) return;
      f.update((now - last) / 1000);
      last = now;
      f.draw(c, W, H);
      if (f.down) setDown(true);
      if (f.result) {
        setResult(f.result);
        if (f.mode === "fight") setStory(f.result);
        setScreen(f.mode === "duel" ? "verdict" : "result");
      }
    };
    frame = requestAnimationFrame(loop);
    const speaker = sound.current;
    const hide = () => speaker.pause(document.hidden);
    document.addEventListener("visibilitychange", hide);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      document.removeEventListener("visibilitychange", hide);
      speaker.close();
    };
  }, [extra, stage]);

  const load = async (login: string): Promise<Fighter> => {
    const res = await fetch(`/api/fighter/${encodeURIComponent(login)}`);
    const json = await res.json();
    if (!res.ok) throw new Error(json.code);
    return json;
  };
  const attempt = async (work: () => Promise<void>) => {
    // This runs inside the click, which is the only time a browser lets sound start.
    sound.current!.unlock();
    setProblem("");
    setLoading(true);
    try { await work(); } catch (error) { setProblem(PROBLEMS[(error as Error).message] ?? PROBLEMS.upstream); }
    setLoading(false);
  };

  const reveal = (f: Fighter) => {
    setNote("");
    stage(new Fight(f, "reveal", sound.current));
    setScreen("reveal");
  };
  const versus = (a: Fighter, b: Fighter) => {
    setRival(b);
    setNote("");
    stage(new Fight(a, "versus", null, Math.random, false, b));
    sound.current!.slam();
    setScreen("versus");
  };
  const enter = (login: string) => attempt(async () => {
    if (challenger) {
      const [a, b] = await Promise.all([load(login), load(challenger)]);
      setWho(a);
      versus(a, b);
      return;
    }
    const f = await load(login);
    setWho(f);
    history.replaceState(null, "", `/u/${encodeURIComponent(login)}`);
    reveal(f);
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const login = tidy(name);
    if (!login) return setProblem("That doesn't look like a GitHub username.");
    void enter(login);
  };
  const pick = (e: FormEvent) => {
    e.preventDefault();
    const login = tidy(target);
    if (!login || !who) return setProblem("That doesn't look like a GitHub username.");
    void attempt(async () => versus(who, await load(login)));
  };

  const start = (mode: "fight" | "duel") => {
    const s = sound.current!;
    s.unlock();
    s.stop();
    s.heat = 0;
    stage(new Fight(who!, mode, s, Math.random, false, mode === "duel" ? rival : null));
    s.start();
    setResult(null);
    setDown(false);
    setProblem("");
    setNote("");
    setScreen(mode);
  };
  const home = () => {
    sound.current!.stop();
    // A full load also clears whoever's link this was.
    location.href = "/";
  };

  useEffect(() => {
    if (screen !== "fight" && screen !== "duel") return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const f = fight.current!, k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") f.strike(-1);
      else if (k === "arrowright" || k === "d") f.strike(1);
      else if ((k === " " || k === "arrowup" || k === "w") && !f.down) f.unleash();
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [screen]);

  const tap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (screen !== "fight" && screen !== "duel") return;
    e.preventDefault();
    const f = fight.current!, box = e.currentTarget.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    const [bx, by, bw, bh] = f.meterBox;
    if (x > bx && x < bx + bw && y > by && y < by + bh) f.unleash();
    else f.strike(x < box.width / 2 ? -1 : 1);
  };

  const real = who && who.login !== extra.login;
  const link = () => `${location.origin}/vs/${encodeURIComponent(real ? who.login : sample)}`;
  const copy = async () => {
    const words = `My ${year} on GitHub came back to fight me. Think you can beat my fighter? ${link()}`;
    try { await navigator.clipboard.writeText(words); setNote("Copied. Paste it anywhere."); } catch { setNote(link()); }
  };
  const save = async () => {
    const el = document.createElement("canvas");
    el.width = 1080;
    el.height = 1350;
    drawPoster(el.getContext("2d")!, who!, fonts, link().replace(/^https?:\/\//, ""), story?.grade);
    const blob = await new Promise<Blob | null>((done) => el.toBlob(done, "image/png"));
    if (!blob) return setNote("The card couldn't be saved. Try again.");
    const file = new File([blob], `${who!.login}-${year}.png`, { type: "image/png" });
    // Phones get the share sheet, where LinkedIn accepts the image directly.
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch { /* closed without sharing */ }
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setNote("Saved. Add it to your post as an image.");
  };
  const linkedin = () => window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link())}`, "_blank", "noopener");

  const numbers = (r: Result): ReactNode => (
    <dl>
      <div><dt>Best combo</dt><dd>{r.maxCombo}</dd></div>
      <div><dt>Counters</dt><dd>{r.counters}</dd></div>
      <div><dt>Hits taken</dt><dd>{r.taken}</dd></div>
      <div><dt>Time</dt><dd>{r.seconds}s</dd></div>
    </dl>
  );

  return (
    <main className={`game ${screen}`}>
      <canvas ref={canvas} className="stage" onPointerDown={tap} aria-label="The fight" role="img" />

      {screen === "title" && (
        <section className="title">
          {challenger
            ? <h1><span>{challenger === sample ? extra.login : challenger}</span> <span>wants to fight</span></h1>
            : <h1><span>Revenge of</span> <span>the repos</span></h1>}
          <form onSubmit={submit}>
            <p>{challenger ? `Enter your GitHub username to turn your ${year} into a fighter, then settle it.` : `Your ${year} on GitHub becomes a fighter. Every project you abandoned comes back to fight it.`}</p>
            <div className="entry">
              <label className="sr" htmlFor="username">GitHub username</label>
              <input id="username" value={name} onChange={(e) => setName(e.target.value)} placeholder="GitHub username" autoComplete="username" autoCapitalize="none" spellCheck={false} enterKeyHint="go" aria-describedby="problem" />
              <button className="hot" disabled={loading}>{loading ? "Loading…" : "Fight"}</button>
            </div>
            <p id="problem" role="alert">{problem}</p>
            <button type="button" className="plain" disabled={loading} onClick={() => enter(sample)}>Play without an account</button>
            <p className="fine">Not affiliated with GitHub. <Link href="/privacy">Privacy</Link></p>
          </form>
        </section>
      )}

      {screen === "reveal" && who && <Reveal who={who} sound={sound.current!} onFight={() => start("fight")} onSkip={() => (fight.current!.reveal = Math.max(fight.current!.reveal, 2.6))} />}

      {screen === "versus" && <section className="ready"><button className="hot" onClick={() => start("duel")} autoFocus>Start</button></section>}

      {screen === "fight" && down && (
        <section className="panel" role="dialog" aria-label="You went down">
          <h2>Get up</h2>
          <p>They only win if you leave them unfinished.</p>
          <button className="hot" onClick={() => { fight.current?.retry(); setDown(false); }} autoFocus>Continue</button>
          <button className="plain" onClick={home}>Quit</button>
        </section>
      )}

      {(screen === "result" || screen === "verdict") && result && who && (
        <section className="panel wide" role="dialog" aria-label="Results">
          <Card who={who} fonts={fonts} grade={story?.grade} won={!!story} />
          <div className="outcome">
            <h2>{screen === "verdict" ? (result.won ? `You beat ${rival!.login}` : `${rival!.login} wins`) : who.risen.length ? "Laid to rest" : "Backlog cleared"}</h2>
            {screen === "result" && who.streak >= 5 && <p>{result.maxCombo >= who.streak ? `You beat your ${who.streak}-day streak with a ${result.maxCombo}-hit combo.` : `Your real streak was ${who.streak} days. Beat it with a longer combo.`}</p>}
            {numbers(result)}
            {screen === "verdict" && !result.won
              ? <button className="hot" onClick={() => start("duel")} autoFocus>Rematch</button>
              : <button className="hot" onClick={copy} autoFocus>Copy challenge link</button>}
            <div className="row">
              <button onClick={save}>Save card</button>
              <button onClick={linkedin}>LinkedIn</button>
              {screen === "verdict" && !story ? <button onClick={() => reveal(who)}>Fight my year</button> : <button onClick={() => start(screen === "verdict" ? "duel" : "fight")}>Fight again</button>}
            </div>
            <form className="entry small" onSubmit={pick}>
              <label className="sr" htmlFor="rival">Opponent&apos;s GitHub username</label>
              <input id="rival" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Fight a friend's username" autoCapitalize="none" spellCheck={false} enterKeyHint="go" />
              <button className="hot" disabled={loading}>{loading ? "…" : "Duel"}</button>
            </form>
            <p role="status" className="note">{problem || note}</p>
            <button className="plain" onClick={home}>Start over</button>
          </div>
        </section>
      )}

      {screen !== "title" && (
        <button className="mute" aria-pressed={muted} onClick={() => { sound.current!.mute(!muted); setMuted(!muted); }}>{muted ? "Sound off" : "Sound on"}</button>
      )}
    </main>
  );
}
