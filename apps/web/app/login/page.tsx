import { Brand } from "@/components/brand";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ role?: string; next?: string; error?: string }> }) {
  const sp = await searchParams;
  const role = sp.role === "founder" ? "founder" : "tester";
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page p-4">
      <div className="w-full max-w-[420px] rounded-[18px] bg-white p-7 shadow-card">
        <Brand />
        <h1 className="mb-1 mt-6 text-[24px] font-extrabold tracking-tight">{role === "founder" ? "Get real testers" : "Earn by testing"}</h1>
        <p className="m-0 text-[14px] text-mute">
          {role === "founder"
            ? "Sign in with your email. We send a one-time link, no password."
            : "Try new products, earn credits for every step and for useful feedback. 1 credit = €0.10."}
        </p>
        {sp.error && (
          <p role="alert" className="mt-4 rounded-xl bg-rose-tint px-3 py-2 text-[13px] text-rose-ink">
            That link is {sp.error === "expired" ? "used or expired" : "not valid"}. Request a new one.
          </p>
        )}
        <LoginForm role={role} next={sp.next ?? ""} />
      </div>
    </div>
  );
}
