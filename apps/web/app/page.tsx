import Link from "next/link";
export default function Landing() {
  return (
    <main className="p-10">
      <h1 className="text-3xl font-extrabold">alpha</h1>
      <div className="mt-4 flex gap-3"><Link className="link" href="/login?role=founder">Get testers</Link><Link className="link" href="/login?role=tester">Earn by testing</Link></div>
    </main>
  );
}
