import { env } from "../env.ts";
import { Stack } from "../stack.ts";

/** The API/browser stack (production images plus the test overlay), built if needed and started on empty volumes. */
export async function startFreshSystemStack(): Promise<Stack> {
  const stack = Stack.system();
  await stack.writeSettings();
  if (!env.SYSTEM_SKIP_BUILD) await stack.build();
  await stack.destroy();
  await stack.up();
  return stack;
}
