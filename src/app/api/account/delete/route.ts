import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  // Anonymize relational user/profile records to preserve order/merchant FK integrity
  await admin
    .from("users")
    .update({ deleted_at: nowIso, email: null, phone: null })
    .eq("id", user.id);

  await admin
    .from("profiles")
    .update({ full_name: "Deleted User", avatar_url: null, updated_at: nowIso })
    .eq("user_id", user.id);

  await Promise.all([
    admin.from("addresses").delete().eq("user_id", user.id),
    admin.from("carts").delete().eq("user_id", user.id),
    admin.from("wishlists").delete().eq("user_id", user.id),
    admin.from("notifications").delete().eq("user_id", user.id),
  ]);

  await admin.from("audit_logs").insert({
    actor_user_id: user.id,
    action: "dpdp_account_deletion",
    entity_type: "user",
    entity_id: user.id,
  });

  // Ban & anonymize auth.users record instead of hard-deleting when orders/merchants exist
  await admin.auth.admin.updateUserById(user.id, {
    ban_duration: "876000h",
    email: `deleted+${user.id}@deleted.zelvo.local`,
    user_metadata: { deleted: true, deleted_at: nowIso },
  });

  await supabase.auth.signOut();
  return NextResponse.json({ deleted: true });
}
