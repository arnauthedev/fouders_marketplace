// Product "picture" for feed cards and the test page. Uses the founder's cover image when there is one,
// otherwise a stylised UI mockup coloured by category (no fake screenshots).
type Cover = { image?: string; hue?: string; emoji?: string };

const BG: Record<string, string> = { cobalt: "#EAF0FF", amber: "#FFF4DC", green: "#ECFDF3", zinc: "#F4F4F5", rose: "#FDECEC" };
type Block = { h: number; w: number; c: string; a: "flex-start" | "flex-end" | "center" | "stretch" };
const UI: Record<string, Block[]> = {
  dash: [{ h: 10, w: 40, c: "#E4E4E7", a: "flex-start" }, { h: 46, w: 100, c: "#D4DCFF", a: "stretch" }, { h: 10, w: 75, c: "#E4E4E7", a: "flex-start" }, { h: 10, w: 55, c: "#E4E4E7", a: "flex-start" }],
  cards: [{ h: 10, w: 50, c: "#E4E4E7", a: "flex-start" }, { h: 54, w: 100, c: "#FFF4DC", a: "stretch" }, { h: 26, w: 100, c: "#F4F4F5", a: "stretch" }],
  chat: [{ h: 18, w: 60, c: "#F4F4F5", a: "flex-start" }, { h: 18, w: 55, c: "#2D5BFF", a: "flex-end" }, { h: 18, w: 70, c: "#F4F4F5", a: "flex-start" }, { h: 18, w: 40, c: "#2D5BFF", a: "flex-end" }],
  rings: [{ h: 10, w: 45, c: "#E4E4E7", a: "flex-start" }, { h: 60, w: 60, c: "#ECFDF3", a: "center" }, { h: 10, w: 80, c: "#E4E4E7", a: "flex-start" }],
  compare: [{ h: 10, w: 50, c: "#E4E4E7", a: "flex-start" }, { h: 40, w: 100, c: "#F4F4F5", a: "stretch" }, { h: 40, w: 100, c: "#D4DCFF", a: "stretch" }],
  game: [{ h: 70, w: 100, c: "#18181B", a: "stretch" }, { h: 14, w: 60, c: "#F5A524", a: "center" }],
};

function pick(category: string, id: string): { ui: Block[]; bg: string } {
  const c = category.toLowerCase();
  if (/game|play/.test(c)) return { ui: UI.game, bg: BG.amber };
  if (/chat|social|message|community/.test(c)) return { ui: UI.chat, bg: BG.cobalt };
  if (/fit|health|habit|sport/.test(c)) return { ui: UI.rings, bg: BG.green };
  if (/ai|model|llm/.test(c)) return { ui: UI.compare, bg: BG.zinc };
  if (/study|note|learn|edu|flash/.test(c)) return { ui: UI.cards, bg: BG.amber };
  const keys = Object.keys(UI);
  const n = [...id].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return { ui: UI[keys[n % 4]], bg: [BG.cobalt, BG.zinc, BG.amber, BG.green][n % 4] };
}

export function Cover({ cover, category, id, height = 170, widthPct = 76, className = "" }: { cover: Cover; category: string; id: string; height?: number; widthPct?: number; className?: string }) {
  const { ui, bg } = pick(category, id);
  const background = cover.hue && BG[cover.hue] ? BG[cover.hue] : bg;
  if (cover.image && /^https:\/\//.test(cover.image)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={cover.image} alt="" referrerPolicy="no-referrer" loading="lazy" className={`block w-full object-cover ${className}`} style={{ height, background }} />
    );
  }
  return (
    <div aria-hidden className={`flex items-end justify-center overflow-hidden px-[18px] pt-[18px] ${className}`} style={{ minHeight: height, background }}>
      <div className="flex flex-col gap-2 rounded-t-[12px] bg-white p-3 shadow-[0_8px_30px_rgba(24,24,27,0.10)]" style={{ width: `${widthPct}%`, height: "82%", minHeight: Math.max(100, height * 0.72) }}>
        <div className="flex gap-[5px]">
          <span className="h-[7px] w-[7px] rounded-full bg-line" />
          <span className="h-[7px] w-[7px] rounded-full bg-line" />
          <span className="h-[7px] w-[7px] rounded-full bg-line" />
        </div>
        {cover.emoji ? (
          <div className="flex flex-1 items-center justify-center text-[40px]">{cover.emoji}</div>
        ) : (
          ui.map((u, i) => <div key={i} className="rounded-md" style={{ height: u.h, width: `${u.w}%`, background: u.c, alignSelf: u.a }} />)
        )}
      </div>
    </div>
  );
}

export const PLATFORM_LABEL: Record<string, string> = { web: "Web", ios: "iPhone", android: "Android", desktop: "Desktop" };
export function kindLabel(category: string, platform: string) {
  const cat = !category || category === "general" ? "Product" : category.length <= 2 ? category.toUpperCase() : category[0].toUpperCase() + category.slice(1);
  return `${cat} · ${PLATFORM_LABEL[platform] ?? platform}`;
}
export function timeLabel(minutes: number, days: number) {
  return `${minutes} min${days > 1 ? ` · ${days} days` : ""}`;
}
export function initials(name: string) {
  return name.replace(/\(.*?\)/g, "").split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
}
