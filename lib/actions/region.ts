import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireAuth } from "@/lib/auth";
import { REGION_COOKIE } from "@/lib/region";

export async function setRegionAction(formData: FormData) {
  const { profile } = await requireAuth();
  if (profile.role !== "SYSADMIN") return;

  const value = String(formData.get("region_id") ?? "");
  const store = await cookies();
  if (!value) {
    store.delete(REGION_COOKIE);
  } else {
    store.set(REGION_COOKIE, value, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  revalidatePath("/", "layout");
}
