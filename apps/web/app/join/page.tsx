import QRCode from "qrcode";
import { Brand } from "@/components/brand";
import { env } from "@/lib/env";

// Printable venue page: scan to sign up. Links carry ?ch=bbh-venue so these sign-ups show as their own channel (SPEC §5).
export const metadata = { title: "Join Alpha", description: "Scan to test products for money, or to get real testers for yours." };
export const dynamic = "force-dynamic";

async function qr(url: string) {
  return QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#18181b", light: "#ffffff" } });
}

export default async function JoinPage() {
  const base = env.appUrl;
  const items = [
    { who: "Testers", title: "Get paid to try new products", sub: "Earn credits for every step you really reach, plus a bonus for useful feedback. Cash or perks, paid directly by the founder.", url: `${base}/login?role=tester&ch=bbh-venue` },
    { who: "Founders", title: "Real testers for your product, today", sub: "Paste your link, set a maximum budget, and see recordings of where people get stuck. First test free.", url: `${base}/login?role=founder&ch=bbh-venue` },
  ];
  const codes = await Promise.all(items.map((i) => qr(i.url)));
  return (
    <main className="min-h-dvh bg-page px-4 py-8 print:bg-white">
      <div className="mx-auto flex max-w-[980px] flex-col gap-6">
        <div className="flex items-center justify-between"><Brand href="/" /><span className="text-[13px] text-mute">Big Berlin Hack · scan with your phone camera</span></div>
        <div className="grid gap-5 md:grid-cols-2">
          {items.map((i, k) => (
            <section key={i.who} className="flex flex-col items-center gap-4 rounded-[24px] bg-white p-7 text-center shadow-card print:shadow-none print:border print:border-line">
              <span className={`rounded-full px-3 py-1 text-[12px] font-bold uppercase tracking-wide ${k === 0 ? "bg-amber-tint text-amber-deep" : "bg-cobalt-tint text-cobalt"}`}>For {i.who.toLowerCase()}</span>
              <h1 className="m-0 text-[26px] font-extrabold leading-tight">{i.title}</h1>
              <p className="m-0 max-w-[360px] text-[14.5px] text-ink-2">{i.sub}</p>
              <div className="w-full max-w-[300px] rounded-[18px] border border-line p-3 [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label={`QR code for ${i.url}`} dangerouslySetInnerHTML={{ __html: codes[k] }} />
              <a href={i.url} className="link break-all text-[13px] font-semibold">{i.url.replace(/^https?:\/\//, "")}</a>
            </section>
          ))}
        </div>
        <p className="m-0 text-center text-[12.5px] text-mute">Alpha never holds money: founders pay testers directly. Live numbers at {base.replace(/^https?:\/\//, "")}/stats</p>
      </div>
    </main>
  );
}
