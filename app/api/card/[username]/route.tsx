import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { INK, SUN, rays } from "@/lib/game/lettering";
import { POSES, drawHero, drawZombie, zombieWalk } from "@/lib/game/rig";
import { loadFighter } from "@/lib/load";
import { SAMPLE } from "@/lib/sample";
import { NAME, siteUrl } from "@/lib/site";
import { SvgContext } from "@/lib/svg";
import type { Fighter } from "@/lib/types";

const W = 1200, H = 630;
const font = (file: string) => readFile(join(process.cwd(), "assets", file));
const fonts = Promise.all([font("DelaGothicOne-latin.ttf"), font("BarlowCondensed-Bold-latin.ttf")]);

function scene(f: Fighter, solo: boolean) {
  const svg = new SvgContext(), c = svg as unknown as CanvasRenderingContext2D;
  c.fillStyle = solo ? f.colors[0] : "#ff5630";
  c.fillRect(0, 0, W, H);
  rays(c, 860, 330, 1500, 0.1, "rgba(255,255,255,0.16)");
  c.fillStyle = SUN;
  c.beginPath();
  c.arc(860, 320, 250, 0, 7);
  c.fill();
  c.fillStyle = "#2a0b28";
  c.fillRect(0, 548, W, 90);
  const put = (x: number, s: number, flip: number, draw: () => void) => { c.save(); c.translate(x, 566); c.scale(s * flip, s); draw(); c.restore(); };
  if (!solo) {
    put(1080, 2.7, -1, () => drawZombie(c, zombieWalk(1.1), true, 3, 1));
    put(690, 1.7, 1, () => drawZombie(c, zombieWalk(2.6), false, 4, 0.6));
  }
  put(solo ? 850 : 880, solo ? 3.7 : 2.9, solo ? -1 : 1, () => drawHero(c, [...POSES[solo ? "idle" : "high"]], f.colors));
  return `data:image/svg+xml;base64,${Buffer.from(svg.toString(W, H)).toString("base64")}`;
}

export async function GET(request: Request, { params }: { params: Promise<{ username: string }> }) {
  const login = decodeURIComponent((await params).username), home = login === SAMPLE;
  const versus = new URL(request.url).searchParams.has("vs");
  // A link preview should always show something, even when GitHub is busy.
  const f = await loadFighter(login).catch(() => null);
  const who = f ?? (await loadFighter(SAMPLE));
  const solo = !!f && !home;
  const [big, ui] = await fonts;
  const title = !solo ? NAME : versus ? "Think you can beat me?" : f.login;
  const sub = !solo ? "Your GitHub year is a fighting game" : versus ? `${f.login}, ${f.rank.toLowerCase()}, power ${f.power.toLocaleString("en-US")}` : `${f.rank}. ${f.style}. Power ${f.power.toLocaleString("en-US")}`;
  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", position: "relative", fontFamily: "Dela" }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={scene(who, solo)} width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center", width: 640, height: 548, paddingLeft: 54 }}>
          <div style={{ display: "flex", background: SUN, color: INK, padding: "10px 24px 22px", fontSize: Math.min(88, title.includes(" ") ? 84 : 980 / title.length), lineHeight: 1.05, transform: "rotate(-3deg)" }}>{title}</div>
          <div style={{ display: "flex", background: INK, color: "#fff", padding: "6px 20px 10px", marginTop: 26, fontSize: 38, fontFamily: "Barlow" }}>{sub}</div>
        </div>
        <div style={{ position: "absolute", left: 54, bottom: 20, display: "flex", color: "#fff", fontSize: 32, fontFamily: "Barlow" }}>{new URL(siteUrl).host}</div>
      </div>
    ),
    {
      width: W, height: H,
      fonts: [{ name: "Dela", data: big, weight: 400 }, { name: "Barlow", data: ui, weight: 700 }],
      headers: { "cache-control": f ? "public, max-age=300, s-maxage=21600, stale-while-revalidate=86400" : "public, max-age=60, s-maxage=60" },
    },
  );
}
