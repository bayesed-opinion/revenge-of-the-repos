"use client";
import { useEffect, useState, type CSSProperties } from "react";
import type { Sound } from "@/lib/game/audio";
import type { Fighter } from "@/lib/types";

export function Reveal({ who, sound, onFight, onSkip }: { who: Fighter; sound: Sound; onFight: () => void; onSkip: () => void }) {
  const [power, setPower] = useState(0);
  const [lit, setLit] = useState(false);

  useEffect(() => {
    const start = performance.now();
    let frame = 0, beat = 0;
    sound.rise();
    const run = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start - 500) / 1700));
      setPower(Math.round(who.power * (1 - (1 - t) ** 3)));
      if (now - beat > 70 && t > 0 && t < 1) { beat = now; sound.tick(t); }
      if (t < 1) frame = requestAnimationFrame(run);
    };
    frame = requestAnimationFrame(run);
    const slam = setTimeout(() => setLit(true), 2600);
    return () => { cancelAnimationFrame(frame); clearTimeout(slam); };
  }, [sound, who]);
  useEffect(() => { if (lit) { sound.slam(); sound.counter(); } }, [lit, sound]);

  if (!lit)
    return (
      <section className="count" onClick={() => { onSkip(); setLit(true); }}>
        <p>Power level</p>
        <strong>{power.toLocaleString("en-US")}</strong>
      </section>
    );
  const dead = who.risen.length;
  return (
    <section className="sheet">
      <p className="rank">{who.rank}, {who.year}</p>
      <h1 style={{ "--fit": Math.min(1, 9 / who.login.length) } as CSSProperties}>{who.login}</h1>
      <p className="style">{who.style}{who.language && <span>from writing mostly {who.language}</span>}</p>
      <ul>
        {who.stats.map((s, i) => (
          <li key={s.label} style={{ animationDelay: `${0.35 + i * 0.12}s` }}>
            <b>{s.label}</b><i><u style={{ width: `${Math.max(3, s.value)}%`, animationDelay: `${0.45 + i * 0.12}s` }} /></i><span>{s.real}</span>
          </li>
        ))}
      </ul>
      <p className="move">Special move <b>{who.special.name}</b></p>
      <div className="go">
        <button className="hot" onClick={onFight} autoFocus>Fight</button>
        <p>
          {dead ? `You started ${who.started} projects this year. ${dead === 1 ? "One is" : `${dead} are`} not staying dead.` : "You left nothing abandoned. Something else is waiting."}
          {who.night && ` And something from ${who.night.clock} is still awake.`}
        </p>
      </div>
    </section>
  );
}
