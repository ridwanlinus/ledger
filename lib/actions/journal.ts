"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth";
import { dbMessage, fail, succeed } from "./util";
import { str } from "@/lib/format";

export async function reverseJournalAction(formData: FormData) {
  const { supabase, profile } = await requireAuth();
  if (profile.role !== "SYSADMIN") fail("/journals", "Hanya Sysadmin yang dapat mengoreksi jurnal.");

  const id = str(formData.get("journal_id"));
  const reason = str(formData.get("reason"));
  const back = str(formData.get("redirect_to")) || "/journals";

  if (reason.length < 5) fail(back, "Alasan koreksi wajib diisi.");

  const { data, error } = await supabase.rpc("reverse_journal", {
    p_journal_id: id,
    p_reason: reason,
  });
  if (error) fail(back, dbMessage(error.message));

  revalidatePath(back);
  revalidatePath("/journals");
  succeed(`/journals/${data}`, "Jurnal balik dibuat.");
}
