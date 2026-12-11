import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function bachsApiBase(secret: string): string | null {
  if (secret.startsWith("sk_sandbox_")) return "https://sandbox-api.bachs.io";
  if (secret.startsWith("sk_live_")) return "https://api.bachs.io";
  return null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ connected: false, message: "Unauthorized" }, 401);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userData.user) return json({ connected: false, message: "Unauthorized" }, 401);

    const { data: isAdmin } = await supabase
      .from("user_roles")
      .select("id")
      .eq("user_id", userData.user.id)
      .eq("role", "admin")
      .maybeSingle();

    if (!isAdmin) return json({ connected: false, message: "Admin access required" }, 403);

    let secret = "";
    const { data: decrypted, error: decryptError } = await supabase.rpc(
      "get_decrypted_platform_setting",
      { p_key: "bachs_secret_key" },
    );
    if (!decryptError && typeof decrypted === "string") secret = decrypted.trim();
    if (!secret || secret.includes("****")) secret = Deno.env.get("BACHS_API_KEY") || "";

    const base = bachsApiBase(secret);
    if (!base) {
      return json({
        connected: false,
        message: "Save a Bachs secret key that starts with sk_live_ or sk_sandbox_, then test again.",
      });
    }

    const response = await fetch(`${base}/v1/products?limit=1`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const environment = secret.startsWith("sk_sandbox_") ? "sandbox" : "live";

    let detail = "";
    let errorCode = "";
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") detail = body.detail;
      if (typeof body?.error_code === "string") errorCode = body.error_code;
    } catch {
      // A successful list response may already have been consumed only when ok.
    }

    const keyAccepted = response.ok || response.status === 400 || response.status === 403 || response.status === 404;
    if (keyAccepted && errorCode !== "UNAUTHORIZED") {
      return json({
        connected: true,
        message: response.ok
          ? `Connected to Bachs ${environment}.`
          : `Bachs accepted the ${environment} key.`,
        environment,
      });
    }

    return json({
      connected: false,
      message: detail || "Bachs rejected the secret key.",
      environment,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connection test failed";
    return json({ connected: false, message }, 500);
  }
});
