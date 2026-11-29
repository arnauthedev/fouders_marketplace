import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { ownedTest } from "@/lib/founder-queries";
import { isUuid } from "@/lib/http";
import { TestEditor, type EditorInitial } from "../_editor/test-editor";
import { editorInitial } from "../_editor/load";

export const metadata = { title: "New stage test" };

export default async function NewTestPage({ searchParams }: { searchParams: Promise<{ retest?: string }> }) {
  const user = await requirePageUser("founder", "/f/tests/new");
  const { retest } = await searchParams;
  let initial: EditorInitial | null = null;
  if (retest && isUuid(retest)) {
    const t = await ownedTest(user.id, retest);
    if (t) initial = await editorInitial(t, { retest: true });
  }
  return (
    <FounderShell user={user} title={initial ? "Re-test your fix" : "New stage test"}>
      <TestEditor mode="create" initial={initial} />
    </FounderShell>
  );
}
