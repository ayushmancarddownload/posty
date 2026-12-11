// Posty Admin function — Supabase Dashboard > Edge Functions me "admin-manage" naam se deploy karein.
// SUPABASE_URL aur SUPABASE_SERVICE_ROLE_KEY Supabase khud deta hai, kuch set nahi karna.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ADMIN_EMAIL = "nirajsidar97@gmail.com"; // apna admin email

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    // Sirf admin email wala login hi aage badhega
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: authData, error: authErr } = await sb.auth.getUser(token);
    const email = authData?.user?.email?.toLowerCase();
    if (authErr || email !== ADMIN_EMAIL.toLowerCase()) {
      return json({ error: "Admin access nahi hai" }, 403);
    }

    const body = await req.json().catch(() => ({}));

    if (body.action === "get-users") {
      const users: any[] = [];
      for (let page = 1; page <= 50; page++) {
        const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        users.push(...data.users);
        if (data.users.length < 1000) break;
      }

      const { data: subs, error: subErr } = await sb.from("subscriptions").select("user_id, plan, pro_until");
      if (subErr) throw subErr;
      const subMap = new Map((subs || []).map((s: any) => [s.user_id, s]));

      const now = Date.now();
      const list = users.map((u) => {
        const meta = u.user_metadata || {};
        const sub: any = subMap.get(u.id);
        const proUntil = Number(sub?.pro_until || 0);
        const isPro = proUntil > now;
        return {
          id: u.id,
          email: u.email || "",
          name: meta.custom_name || meta.full_name || meta.name || (u.email || "User").split("@")[0],
          avatar: meta.custom_pic || meta.avatar_url || meta.picture || "",
          plan: sub?.plan || "free",
          isPro,
          daysLeft: isPro ? Math.ceil((proUntil - now) / 86400000) : 0,
        };
      }).sort((a, b) => Number(b.isPro) - Number(a.isPro));

      return json({
        users: list,
        stats: { totalUsers: list.length, activePro: list.filter((u) => u.isPro).length },
      });
    }

    if (body.action === "set-pro") {
      const { targetUserId, days, plan } = body;
      if (!targetUserId) return json({ error: "User ID missing" }, 400);

      let proUntil = 0;
      if (Number(days) > 0) {
        const { data: existing } = await sb.from("subscriptions")
          .select("pro_until").eq("user_id", targetUserId).maybeSingle();
        const start = Math.max(Date.now(), Number(existing?.pro_until || 0));
        proUntil = start + Number(days) * 86400000;
      }

      const { error } = await sb.from("subscriptions").upsert(
        { user_id: targetUserId, plan: Number(days) > 0 ? plan : "free", pro_until: proUntil },
        { onConflict: "user_id" },
      );
      if (error) throw error;
      return json({ success: true, proUntil });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    return json({ error: (err as Error).message || "Server error" }, 500);
  }
});
