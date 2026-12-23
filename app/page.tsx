import { Game } from "@/components/game";
import { makeFighter } from "@/lib/fighter";
import { preview } from "@/lib/preview";
import { SAMPLE, sampleYear } from "@/lib/sample";
import { NAME } from "@/lib/site";
import { recapYear } from "@/lib/year";

export const revalidate = 3600;
export const metadata = preview(NAME, SAMPLE, "", true);

export default function Home() {
  const year = recapYear();
  return <Game year={year} sample={SAMPLE} extra={makeFighter(sampleYear(year))} />;
}
