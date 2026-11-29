import { Brand } from "@/components/brand";
import { readToken } from "@/lib/sourcing";

export const metadata = { title: "Opt out", robots: { index: false } };

export default async function OptOutPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }) {
  const { token } = await params;
  const { done } = await searchParams;
  const valid = !!readToken("optout", token);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page p-4">
      <div className="w-full max-w-[420px] rounded-[18px] bg-white p-7 shadow-card">
        <Brand />
        {!valid ? <h1 className="mb-1 mt-6 text-[22px] font-extrabold">This link is not valid</h1>
          : done ? (<><h1 className="mb-1 mt-6 text-[22px] font-extrabold">Done. We won't contact you again.</h1><p className="m-0 text-[14px] text-mute">We deleted the details we held about you. We keep only a one-way hash of your email so we can't contact you by mistake.</p></>)
          : (<>
              <h1 className="mb-1 mt-6 text-[22px] font-extrabold">Stop these emails?</h1>
              <p className="m-0 text-[14px] text-mute">One click and we delete what we know about you and never email you about Alpha again.</p>
              <form method="post" action={`/api/optout/${encodeURIComponent(token)}`}><button type="submit" className="mt-5 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-bold text-white">Opt out and delete my data</button></form>
            </>)}
      </div>
    </div>
  );
}
