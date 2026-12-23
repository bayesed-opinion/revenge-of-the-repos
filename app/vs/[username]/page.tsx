import { Game } from "@/components/game";
import { makeFighter } from "@/lib/fighter";
import { preview } from "@/lib/preview";
import { SAMPLE, sampleYear } from "@/lib/sample";
import { recapYear } from "@/lib/year";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props) {
  const login = decodeURIComponent((await params).username);
  return preview(login === SAMPLE ? "Think you can win?" : `${login} wants to fight you`, login, "?vs=1");
}

export default async function Page({ params }: Props) {
  const year = recapYear();
  return <Game year={year} sample={SAMPLE} extra={makeFighter(sampleYear(year))} challenger={decodeURIComponent((await params).username)} />;
}
