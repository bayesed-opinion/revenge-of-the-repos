"use client";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { CARD, drawBack, drawFront } from "@/lib/game/card";
import type { Fonts } from "@/lib/game/lettering";
import type { Fighter } from "@/lib/types";

/** A foil card you can tilt and turn over. */
export function Card({ who, fonts, grade, won }: { who: Fighter; fonts: Fonts; grade?: string; won: boolean }) {
  const front = useRef<HTMLCanvasElement>(null), back = useRef<HTMLCanvasElement>(null);
  const [turned, setTurned] = useState(false);
  const [tilt, setTilt] = useState<[number, number] | null>(null);

  useEffect(() => {
    drawFront(front.current!.getContext("2d")!, who, fonts, grade);
    drawBack(back.current!.getContext("2d")!, who, fonts, won);
  }, [who, fonts, grade, won]);

  const lean = (e: PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    setTilt([(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]);
  };
  const [x, y] = tilt ?? [0.5, 0.5];
  return (
    <button
      type="button" className={`card${turned ? " turned" : ""}${tilt ? " held" : ""}`} aria-pressed={turned}
      aria-label={`${who.login}'s fighter card. ${turned ? "Show the front" : "Turn it over"}`}
      onPointerMove={lean} onPointerLeave={() => setTilt(null)} onClick={() => setTurned(!turned)}
      style={{ "--x": x, "--y": y } as CSSProperties}
    >
      <span className="body">
        <span className="side"><canvas ref={front} width={CARD.w} height={CARD.h} /><i className="foil" /><i className="glare" /></span>
        <span className="side rear"><canvas ref={back} width={CARD.w} height={CARD.h} /><i className="glare" /></span>
      </span>
    </button>
  );
}
