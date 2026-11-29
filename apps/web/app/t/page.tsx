import { requirePageUser } from "@/lib/auth";
import { TesterShell } from "@/components/tester-shell";
export default async function TesterHome() {
  const user = await requirePageUser("tester", "/t");
  return <TesterShell user={user}><h1 className="text-2xl font-extrabold">Hi {user.name}</h1></TesterShell>;
}
