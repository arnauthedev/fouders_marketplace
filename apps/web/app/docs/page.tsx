import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { env } from "@/lib/env";
import { CodeBlock, CodePanel, ParamTable } from "./docs-ui";

export const metadata = { title: "SDK & events" };

const NAV = [
  { title: "Getting started", items: [["quickstart", "Quickstart"], ["verification", "How verification works"], ["steps", "Steps from your test"]] },
  { title: "API reference", items: [["step", "alpha.step"], ["variant", "alpha.variant"], ["release", "alpha.release"], ["more", "track & identify"], ["events", "Events API"]] },
  { title: "Guides", items: [["ab", "A/B experiments"], ["privacy", "Recording & privacy"]] },
] as const;

function H2({ id, children, n }: { id: string; children: React.ReactNode; n?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      {n && <span className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-lg bg-cobalt-tint font-mono text-[13px] font-semibold text-cobalt">{n}</span>}
      <h2 id={id} className="m-0 scroll-mt-20 text-[19px] font-extrabold">{children}</h2>
    </div>
  );
}
const P = ({ children }: { children: React.ReactNode }) => <p className="mb-0 mt-2.5 leading-[1.7] text-ink-2">{children}</p>;
const Section = ({ children }: { children: React.ReactNode }) => <section className="mt-[30px] border-t border-page pt-6">{children}</section>;
const C = ({ children }: { children: React.ReactNode }) => <code className="rounded-md bg-page px-1.5 py-0.5 font-mono text-[12.5px]">{children}</code>;

export default async function DocsPage() {
  const user = await currentUser();
  const products =
    user?.role === "founder"
      ? await q<{ id: string; name: string; sdk_key: string }>("SELECT id, name, sdk_key FROM products WHERE founder_id = $1 ORDER BY created_at DESC LIMIT 5", [user.id])
      : [];
  const product = products[0];
  const steps = product
    ? await q<{ label: string; sdk_event: string | null; credits: number; verification: string }>(
        `SELECT s.label, s.sdk_event, s.credits, s.verification FROM steps s
         WHERE s.test_id = (SELECT id FROM tests WHERE product_id = $1 ORDER BY created_at DESC LIMIT 1) ORDER BY s.ord`,
        [product.id],
      )
    : [];
  const key = product?.sdk_key ?? "pk_your_public_key";
  const base = env.appUrl;
  const firstStep = steps.find((s) => s.sdk_event)?.sdk_event ?? "made_flashcards";

  const snippet = `<script src="${base}/sdk.js" data-key="${key}" defer></script>`;
  const samples = [
    { label: "Script tag", code: `<!-- in your <head>, once -->\n${snippet}\n\n<script>\n  // when a user reaches a step\n  alpha.step('${firstStep}', { count: 12 })\n</script>` },
    {
      label: "JavaScript",
      code: `// after the SDK script has loaded\nalpha.init({ key: '${key}' }) // not needed with data-key\n\n// mark the steps you defined in Alpha\nawait alpha.step('signed_up')\nawait alpha.step('${firstStep}', { count: 12 })\n\n// A/B test, sticky per user\nconst v = await alpha.variant('share_button', ['A', 'B'], { goal: 'shared_note' })\nif (v === 'B') showShareNextToTitle()\n\n// after each deploy\nalpha.release('1.4.2')`,
    },
    {
      label: "cURL",
      code: `curl -X POST ${base}/api/ingest \\\n  -H 'content-type: text/plain' \\\n  -d '{"key":"${key}","uid":"user-123",\n       "events":[{"type":"step","name":"${firstStep}",\n                  "props":{"count":12}}]}'`,
    },
  ];
  const response = {
    title: "POST /api/ingest",
    status: "200",
    body: JSON.stringify({ ok: true, accepted: 1, audience: "tester", steps: { [firstStep]: { verified: true, credits: 10, first: true } } }, null, 2),
  };

  return (
    <div className="min-h-dvh bg-white text-[14.5px] text-ink">
      <header className="sticky top-0 z-20 flex h-[60px] items-center gap-4 border-b border-line bg-white/95 px-4 backdrop-blur sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-ink no-underline">
          <span aria-hidden className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-ink"><span className="h-[9px] w-[9px] rounded-full bg-amber" /></span>
          <span className="text-[18px] font-extrabold">alpha</span>
          <span className="text-[14px] font-semibold text-mute">docs</span>
        </Link>
        <div className="flex-1" />
        <span className="hidden rounded-[7px] border border-line px-2 py-1 font-mono text-[12px] text-ink-2 sm:inline">v1 · 2026-11</span>
        <Link href={user?.role === "founder" ? "/f" : "/login?role=founder"} className="inline-flex h-9 items-center rounded-[10px] bg-ink px-3.5 text-[13px] font-bold text-white no-underline">
          {user?.role === "founder" ? "Dashboard" : "Get your key"}
        </Link>
      </header>

      <div className="flex flex-wrap">
        <nav aria-label="Docs" className="hidden flex-[1_1_220px] flex-col gap-0.5 border-r border-page px-4 py-[22px] text-[13.5px] md:flex md:max-w-[250px]">
          {NAV.map((g) => (
            <div key={g.title} className="flex flex-col gap-0.5">
              <div className="px-2.5 pb-1.5 pt-3 text-[11.5px] font-bold uppercase tracking-[0.06em] text-mute">{g.title}</div>
              {g.items.map(([id, label]) => (
                <a key={id} href={`#${id}`} className="rounded-lg px-2.5 py-[7px] font-medium text-ink-2 no-underline hover:bg-cobalt-tint hover:text-cobalt">{label}</a>
              ))}
            </div>
          ))}
        </nav>

        <div className="flex min-w-0 flex-[999_1_560px] flex-wrap">
          <article className="min-w-0 max-w-[720px] flex-[1_1_460px] px-5 pb-12 pt-8 sm:px-9">
            <div id="quickstart" className="scroll-mt-20 text-[13px] font-bold text-cobalt">Getting started</div>
            <h1 className="mb-0 mt-2 text-[30px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[34px]">Verify every step in three lines</h1>
            <P>
              Without the SDK, Alpha verifies steps from each tester&apos;s recording. Add the SDK and steps are confirmed the moment they
              happen, you get live funnels from testers <em>and</em> your real users, A/B tests and bot filtering, and testers get their credits instantly.
            </P>

            {products.length > 0 && (
              <div className="mt-5 rounded-xl border border-cobalt/20 bg-cobalt-tint px-4 py-3 text-[13.5px]">
                Your public key for <strong>{product.name}</strong>: <code className="font-mono font-semibold">{product.sdk_key}</code>. The snippets on this page already use it.
              </div>
            )}

            <Section>
              <H2 id="install" n="1">Add the script</H2>
              <P>One small file, no dependencies. Works in any web app; mobile SDKs come later. Public keys (<C>pk_…</C>) can only send events for your own product.</P>
              <CodeBlock code={snippet} />
            </Section>
            <Section>
              <H2 id="mark" n="2">Mark the steps you defined</H2>
              <P>Use the same step ids as in your test (New test → each step&apos;s SDK event). Alpha links the event to the tester&apos;s session and locks their credits.</P>
              <CodeBlock code={`alpha.step('${firstStep}', { count: 12 })`} />
            </Section>
            <Section>
              <H2 id="ship" n="3">Tell Alpha when you deploy</H2>
              <P>On the continuous plan a release triggers a fresh AI analysis, so you see whether a fix worked.</P>
              <CodeBlock code={`alpha.release('1.4.2')`} />
            </Section>

            <Section>
              <H2 id="verification">How verification works</H2>
              <P>
                Alpha opens your product for testers with <C>?alpha_session=…</C> in the URL. The SDK keeps that id for the tab, so every event
                from that tab belongs to the tester&apos;s session. When <C>alpha.step(id)</C> fires, the matching step is verified immediately
                (<C>verified_by: sdk</C>). Without the SDK, Gemini checks the screen recording instead, and the recording stays the fallback and the evidence.
              </P>
              <P>Everyone without an <C>alpha_session</C> counts as a real user. Founders see both groups separately, so you can tell whether tester feedback is representative.</P>
            </Section>

            <Section>
              <H2 id="steps">Steps from your test</H2>
              {steps.length ? (
                <>
                  <P>The steps of your latest test and the ids to send:</P>
                  <ParamTable
                    label="Steps"
                    rows={steps.map((s) => ({ name: s.sdk_event ?? "(recording only)", type: `${s.credits} cr · ${s.verification}`, desc: s.label }))}
                  />
                </>
              ) : (
                <P>
                  Each step you define in <Link className="link" href="/f/tests/new">New test</Link> has an SDK event id such as <C>signed_up</C>,{" "}
                  <C>imported_note</C> or <C>made_flashcards</C>. Sign in as a founder to see your own.
                </P>
              )}
            </Section>

            <Section>
              <H2 id="step">alpha.step(name, props?)</H2>
              <ParamTable
                label="alpha.step parameters"
                rows={[
                  { name: "name", type: "string · required", desc: "The step id from your test, e.g. made_flashcards." },
                  { name: "props", type: "object · optional", desc: "Numbers, booleans or short strings that help verify the step, like a count. Never personal data." },
                  { name: "returns", type: "Promise", desc: "{ verified, credits, first }: whether the step was verified for a tester session and the credits locked in." },
                ]}
              />
            </Section>

            <Section>
              <H2 id="variant">alpha.variant(key, variants, options?)</H2>
              <P>Returns a sticky variant. Alpha assigns it on the server (hash of user + key, 50/50 for two variants) and records one exposure per user.</P>
              <ParamTable
                label="alpha.variant parameters"
                rows={[
                  { name: "key", type: "string · required", desc: "Experiment id, e.g. share_button. Created on the first call." },
                  { name: "variants", type: "string[] · required", desc: "2 to 4 variant names. The first one is the control." },
                  { name: "options.goal", type: "string · optional", desc: "The step or event that counts as a conversion. You can also set it later in Improve." },
                  { name: "returns", type: "Promise<string>", desc: "The variant to render. Falls back to the first variant if Alpha can't be reached." },
                ]}
              />
            </Section>

            <Section>
              <H2 id="release">alpha.release(version)</H2>
              <P>Call once after each deploy, e.g. with your git tag or build number. Shown in Improve next to the funnel, and on the continuous plan it triggers a new analysis.</P>
            </Section>

            <Section>
              <H2 id="more">alpha.track(name, props?) · alpha.identify(userId)</H2>
              <P>
                <C>track</C> records any custom event (and counts as a conversion if it is an experiment&apos;s goal). <C>identify</C> swaps the anonymous
                browser id for your own user id so variants stay the same across devices; Alpha only stores a hash of it.
              </P>
              <P>Automatic events: page views (including SPA navigation), clicks as a short selector like <C>button#share</C>, rage clicks (three fast clicks on the same element), JavaScript errors, and a bot score for each event. Bot-like events never verify a step.</P>
            </Section>

            <Section>
              <H2 id="events">Events API</H2>
              <P>The SDK batches events (every 2 s or 50 events) and posts them as <C>text/plain</C> JSON, without cookies. You can call it directly from your server too.</P>
              <ParamTable
                label="Ingest body"
                rows={[
                  { name: "key", type: "string", desc: "Your public key, pk_…" },
                  { name: "uid", type: "string", desc: "Any stable, non-personal id for the user (the SDK uses a random id)." },
                  { name: "session", type: "uuid · optional", desc: "The alpha_session id for tester sessions. Ignored unless it belongs to your product." },
                  { name: "events[]", type: "≤ 50 per call", desc: "{ type: page | click | rage_click | error | step | custom | release, name, props?, ts? }" },
                ]}
              />
              <CodeBlock code={`POST ${base}/api/ingest\nPOST ${base}/api/sdk/variant   { key, uid, session?, experiment, variants, goal? }`} />
            </Section>

            <Section>
              <H2 id="ab">A/B experiments</H2>
              <P>
                Results appear in Improve, separately for Alpha testers and your real users. Alpha uses a Bayesian beta-binomial model: you see the
                probability that B is better and the expected lift. At 95% it recommends a winner; below that it says &ldquo;keep running&rdquo; and
                estimates how many more users each variant needs.
              </P>
            </Section>

            <Section>
              <H2 id="privacy">Recording &amp; privacy</H2>
              <div className="mt-3 rounded-xl border border-line bg-subtle px-4 py-3 leading-[1.7] text-ink-2">
                <strong className="text-ink">Privacy.</strong> The SDK never sends keystrokes, form values, page text or screen content. Only step
                names, page paths, click selectors, errors and the props you pass. Screen recordings happen only in Alpha&apos;s own tester app, after
                the tester gives explicit consent, and are visible only to the founder of that test.
              </div>
            </Section>
          </article>

          <aside className="min-w-0 flex-[1_1_340px] px-5 pb-10 pt-8 lg:max-w-[460px]">
            <div className="lg:sticky lg:top-[84px]">
              <CodePanel samples={samples} response={response} />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
