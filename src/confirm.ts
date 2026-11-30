import { z } from "zod";

/** Every tool that publishes, edits or deletes takes this. Without confirm:true it only previews. */
export const confirmInput = {
  confirm: z.boolean().default(false).describe("Set true to actually perform the action. Default false returns a preview only."),
};

export function previewOrRun<T>(confirm: boolean, preview: unknown, run: () => Promise<T>) {
  if (!confirm) return Promise.resolve({ executed: false as const, preview, note: "Dry run. Call again with confirm: true to perform it." });
  return run().then(result => ({ executed: true as const, result }));
}
