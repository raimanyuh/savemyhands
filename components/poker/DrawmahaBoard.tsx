import type { CSSProperties } from "react";
import PlayingCard from "./PlayingCard";
import { scaled } from "./scale";

export default function DrawmahaBoard({ cards, mobile = false }: { cards: string[]; mobile?: boolean }) {
  return <div aria-label="Community board" className="flex justify-center" style={{ gap: mobile ? 3 : scaled(5), ...(mobile ? { "--smh-u": 0.65 } as CSSProperties : {}) }}>
    {Array.from({ length: 5 }, (_, index) => <div key={`${index}-${cards[index] ?? "empty"}`} aria-label={`Board card ${index + 1}${cards[index] ? ` ${cards[index]}` : " not dealt"}`} className={cards[index] ? "smh-draw-card-enter" : undefined}>
      <PlayingCard size="sm" rank={cards[index]?.slice(0, -1)} suit={cards[index]?.slice(-1)} />
    </div>)}
  </div>;
}
