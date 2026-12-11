import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const DEFAULT_RETURN = "https://www.useqiv.com/payment-callback";

function isSafeAppReturnUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname;
    if (path !== "/payment-callback" && path !== "/wallet") return false;
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol === "http:" && (host === "localhost" || host === "127.0.0.1")) return true;
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function redirectTo(url: string, params: Record<string, string>): Response {
  const target = new URL(isSafeAppReturnUrl(url) ? url : DEFAULT_RETURN);
  for (const [key, value] of Object.entries(params)) {
    if (value) target.searchParams.set(key, value);
  }
  return new Response(null, {
    status: 302,
    headers: { ...corsHeaders, Location: target.toString() },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const url = new URL(req.url);
  const checkoutId = url.searchParams.get("checkout_id") || "";
  if (!checkoutId) {
    return redirectTo(DEFAULT_RETURN, { payment_status: "cancelled", status: "cancelled" });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: walletTx, error } = await supabase
      .from("wallet_transactions")
      .select("reference_id, payment_metadata")
      .eq("gateway_provider_reference", checkoutId)
      .maybeSingle();

    if (error) console.error("Bachs return lookup failed:", error.message);

    const meta = walletTx?.payment_metadata && typeof walletTx.payment_metadata === "object"
      ? walletTx.payment_metadata as Record<string, unknown>
      : {};
    const txRef = typeof walletTx?.reference_id === "string" ? walletTx.reference_id : "";
    const returnUrl = typeof meta.return_url === "string" ? meta.return_url : DEFAULT_RETURN;

    if (!txRef) {
      console.error("No payment found for Bachs checkout:", checkoutId);
      return redirectTo(DEFAULT_RETURN, { payment_status: "pending_fulfillment", status: "pending" });
    }

    return redirectTo(returnUrl, {
      tx_ref: txRef,
      payment_status: "successful",
      status: "successful",
    });
  } catch (error) {
    console.error("Bachs return error:", error instanceof Error ? error.message : error);
    return redirectTo(DEFAULT_RETURN, { payment_status: "pending_fulfillment", status: "pending" });
  }
});
