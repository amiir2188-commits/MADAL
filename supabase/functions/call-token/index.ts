import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { AccessToken } from "npm:livekit-server-sdk@2.20.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return reply({ error: "Sign in is required" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const livekitUrl = Deno.env.get("LIVEKIT_URL");
  const livekitKey = Deno.env.get("LIVEKIT_API_KEY");
  const livekitSecret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!supabaseUrl || !anonKey || !serviceKey || !livekitUrl || !livekitKey || !livekitSecret) {
    return reply({ error: "Wicitaannada LiveKit weli lama habayn." }, 503);
  }
  const auth = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await auth.auth.getUser();
  if (authError || !authData.user) return reply({ error: "Session-kaagu ma shaqaynayo; dib u gal." }, 401);
  let body: { call_id?: string; group_call_id?: string };
  try { body = await req.json(); } catch { return reply({ error: "Codsi khaldan." }, 400); }
  if ((!body.call_id && !body.group_call_id) || (body.call_id && body.group_call_id)
      || !/^[0-9a-f-]{36}$/i.test(body.call_id || body.group_call_id || "")) {
    return reply({ error: "Call ID khaldan." }, 400);
  }
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const userId = authData.user.id;
  let call: { id: string; caller_id: string; room_name: string; call_type: string; status: string; created_at: string };
  if (body.group_call_id) {
    const { data, error } = await admin.from("madal_chat_group_calls")
      .select("id,group_id,caller_id,room_name,call_type,status,created_at")
      .eq("id", body.group_call_id).maybeSingle();
    if (error || !data) return reply({ error: "Wicitaanka kooxda lama helin." }, 404);
    const { data: membership, error: memberError } = await admin.from("madal_chat_group_members")
      .select("group_id").eq("group_id", data.group_id).eq("user_id", userId).maybeSingle();
    if (memberError || !membership) return reply({ error: "Kooxdan xubin kama tihid." }, 403);
    if (!["ringing", "active"].includes(data.status)) return reply({ error: "Wicitaanka kooxdu wuu dhammaaday." }, 410);
    call = data;
  } else {
    const { data, error } = await admin.from("madal_direct_calls")
      .select("id,caller_id,callee_id,room_name,call_type,status,created_at")
      .eq("id", body.call_id).maybeSingle();
    if (error || !data) return reply({ error: "Wicitaankan lama helin." }, 404);
    if (userId !== data.caller_id && userId !== data.callee_id) return reply({ error: "Ma lihid oggolaansho wicitaankan." }, 403);
    if (!["ringing", "accepted"].includes(data.status)) return reply({ error: "Wicitaankan wuu dhammaaday." }, 410);
    if (data.status === "ringing" && Date.now() - new Date(data.created_at).getTime() > 120000) return reply({ error: "Wicitaanku wuu dhacay." }, 410);
    call = data;
  }
  const token = new AccessToken(livekitKey, livekitSecret, { identity: userId, ttl: "2h" });
  token.addGrant({ roomJoin: true, room: call.room_name, canPublish: true, canSubscribe: true, canPublishData: true });
  return reply({ token: await token.toJwt(), server_url: livekitUrl, call_type: call.call_type });
});
