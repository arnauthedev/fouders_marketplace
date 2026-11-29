import { Brand } from "@/components/brand";

export const metadata = { title: "You're on the waitlist" };

export default function WaitlistPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page p-4">
      <div className="w-full max-w-[440px] rounded-[18px] bg-white p-7 shadow-card">
        <Brand />
        <h1 className="mb-2 mt-6 text-[24px] font-extrabold tracking-tight">You're on the waitlist</h1>
        <p className="m-0 text-[14px] text-mute">We'll notify you when a founder fits. We need a real name, an email and a current role to match you, so if you add your role later, just sign in again to continue.</p>
        <a href="/join/flow" className="link mt-4 inline-block text-[14px] font-semibold">Update my details</a>
      </div>
    </div>
  );
}
