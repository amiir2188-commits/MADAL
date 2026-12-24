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
  let body: { call_id?: string };
  try { body = await req.json(); } catch { return reply({ error: "Codsi khaldan." }, 400); }
  if (!body.call_id || !/^[0-9a-f-]{36}$/i.test(body.call_id)) return reply({ error: "Call ID khaldan." }, 400);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: call, error } = await admin.from("madal_direct_calls")
    .select("id,caller_id,callee_id,room_name,call_type,status,created_at")
    .eq("id", body.call_id).maybeSingle();
  if (error || !call) return reply({ error: "Wicitaankan lama helin." }, 404);
  const userId = authData.user.id;
  if (userId !== call.caller_id && userId !== call.callee_id) return reply({ error: "Ma lihid oggolaansho wicitaankan." }, 403);
  if (!["ringing", "accepted"].includes(call.status)) return reply({ error: "Wicitaankan wuu dhammaaday." }, 410);
  if (Date.now() - new Date(call.created_at).getTime() > 120000) return reply({ error: "Wicitaanku wuu dhacay." }, 410);
  const token = new AccessToken(livekitKey, livekitSecret, { identity: userId, ttl: "2h" });
  token.addGrant({ roomJoin: true, room: call.room_name, canPublish: true, canSubscribe: true, canPublishData: true });
  return reply({ token: await token.toJwt(), server_url: livekitUrl, call_type: call.call_type });
});
