import Link from "next/link";

export function Brand({ href = "/", size = 34 }: { href?: string; size?: number }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 text-ink no-underline">
      <span aria-hidden className="inline-flex items-center justify-center bg-ink" style={{ width: size, height: size, borderRadius: size * 0.3 }}>
        <span className="block rounded-full bg-amber" style={{ width: size / 3, height: size / 3 }} />
      </span>
      <span className="text-[19px] font-extrabold tracking-tight">alpha</span>
    </Link>
  );
}
