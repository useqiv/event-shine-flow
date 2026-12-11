import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-bachs-signature, x-bachs-signature-v2, x-bachs-timestamp",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyBachsSignature(rawBody: string, req: Request, secret: string): Promise<boolean> {
  const v2 = req.headers.get("x-bachs-signature-v2");
  let timestamp = "";
  const signatures: string[] = [];

  if (v2) {
    for (const part of v2.split(",")) {
      const separator = part.indexOf("=");
      if (separator === -1) continue;
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (key === "t") timestamp = value;
      if (key === "v1" && value) signatures.push(value);
    }
  } else {
    timestamp = (req.headers.get("x-bachs-timestamp") || "").trim();
    const legacy = (req.headers.get("x-bachs-signature") || "").trim();
    if (legacy) signatures.push(legacy);
  }

  const ts = Number(timestamp);
  if (!timestamp || !Number.isFinite(ts) || signatures.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - ts) > 300) return false;

  const expected = (await hmacSha256Hex(secret, `${timestamp}.${rawBody}`)).toLowerCase();
  return signatures.some((signature) => timingSafeEqual(expected, signature.toLowerCase()));
}

function bachsApiBase(secret: string): string | null {
  if (secret.startsWith("sk_sandbox_")) return "https://sandbox-api.bachs.io";
  if (secret.startsWith("sk_live_")) return "https://api.bachs.io";
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function readString(source: Record<string, unknown> | null, key: string): string {
  const value = source?.[key];
  return typeof value === "string" ? value : "";
}

function unwrapSession(payload: unknown): Record<string, unknown> {
  const record = asRecord(payload) || {};
  const nested = asRecord(record.data);
  if (nested && (nested.checkout_id || nested.reference || nested.status || nested.payment_status)) {
    return nested;
  }
  return record;
}

function sessionAmount(session: Record<string, unknown>): string {
  const direct = readString(session, "amount");
  if (direct) return direct;
  const pricing = asRecord(session.pricing);
  return readString(pricing, "amount");
}

function sessionCurrency(session: Record<string, unknown>): string {
  const direct = readString(session, "currency") || readString(session, "billing_currency");
  if (direct) return direct;
  const pricing = asRecord(session.pricing);
  return readString(pricing, "currency");
}

function amountsMatch(actual: string, expected: number): boolean {
  const paid = Number(actual);
  if (!Number.isFinite(paid) || !Number.isFinite(expected) || expected <= 0) return false;
  return Math.abs(paid - expected) <= Math.max(expected * 0.01, 0.05);
}

async function loadSecret(supabase: any, key: string, envName: string): Promise<string> {
  const { data, error } = await supabase.rpc("get_decrypted_platform_setting", { p_key: key });
  let value = !error && typeof data === "string" ? data.trim() : "";
  if (!value || value.includes("****")) value = (Deno.env.get(envName) || "").trim();
  return value;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const rawBody = await req.text();
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    const webhookSecret = await loadSecret(supabase, "bachs_webhook_secret", "BACHS_WEBHOOK_SECRET");
    if (!webhookSecret) {
      console.error("Bachs webhook secret is not configured");
      return json({ error: "Webhook secret not configured" }, 500);
    }

    const valid = await verifyBachsSignature(rawBody, req, webhookSecret);
    if (!valid) {
      console.error("Rejected Bachs webhook with an invalid signature");
      return json({ error: "Invalid signature" }, 401);
    }

    const event = JSON.parse(rawBody) as {
      id?: string;
      type?: string;
      data?: Record<string, unknown>;
    };
    const eventType = event.type || "";
    const data = asRecord(event.data) || {};

    const isCollection = eventType === "collection.succeeded" &&
      String(data.status || "").toUpperCase() === "SUCCEEDED";
    const isCheckoutPaid = eventType === "checkout.completed" && data.payment_status === "paid";
    if (!isCollection && !isCheckoutPaid) {
      return json({ received: true, ignored: eventType || "unknown" });
    }

    const checkoutId = readString(data, "checkout_id");
    if (!checkoutId) return json({ error: "Missing checkout_id" }, 400);

    const apiKey = await loadSecret(supabase, "bachs_secret_key", "BACHS_API_KEY");
    const apiBase = bachsApiBase(apiKey);
    if (!apiBase) {
      console.error("Bachs API key missing while handling a paid webhook");
      return json({ error: "Bachs API key not configured" }, 500);
    }

    const sessionResponse = await fetch(`${apiBase}/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const sessionText = await sessionResponse.text();
    if (!sessionResponse.ok) {
      console.error("Bachs checkout lookup failed:", sessionResponse.status);
      return json({ error: "Could not confirm checkout with Bachs" }, 500);
    }

    const session = unwrapSession(JSON.parse(sessionText));
    const paymentStatus = readString(session, "payment_status");
    const sessionStatus = readString(session, "status");
    const paid = paymentStatus === "paid" || sessionStatus === "completed";
    if (!paid) {
      console.log("Bachs checkout not paid yet:", checkoutId, sessionStatus, paymentStatus);
      return json({ error: "Checkout is not paid yet" }, 500);
    }

    const metadata = asRecord(session.metadata) || asRecord(data.metadata) || {};
    const txRef = readString(session, "reference") || readString(metadata, "tx_ref") || readString(data, "reference");
    if (!txRef) return json({ error: "Checkout has no reference" }, 400);

    const { data: walletTx, error: walletError } = await supabase
      .from("wallet_transactions")
      .select("id, status, reference_id, currency, payment_metadata")
      .eq("reference_id", txRef)
      .maybeSingle();

    if (walletError || !walletTx) {
      console.error("No pending payment for Bachs reference:", txRef, walletError?.message);
      return json({ error: "Payment reference not found" }, 500);
    }

    if (walletTx.status === "completed") return json({ received: true, already_fulfilled: true });

    const storedMeta = asRecord(walletTx.payment_metadata) || {};
    if (storedMeta.gateway && storedMeta.gateway !== "bachs") {
      console.error("Refusing to fulfill a non-Bachs payment from the Bachs webhook:", txRef);
      return json({ error: "Gateway mismatch" }, 400);
    }

    const expectedAmount = Number(storedMeta.charged_amount);
    const paidAmount = sessionAmount(session) || readString(data, "amount");
    const paidCurrency = (sessionCurrency(session) || readString(data, "currency") || walletTx.currency || "").toUpperCase();
    const expectedCurrency = String(storedMeta.charge_currency || walletTx.currency || "").toUpperCase();

    if (!paidAmount) {
      console.error("Bachs checkout did not include an amount", checkoutId, Object.keys(session));
      return json({ error: "Checkout amount missing" }, 500);
    }

    if (!amountsMatch(paidAmount, expectedAmount) || (expectedCurrency && paidCurrency && paidCurrency !== expectedCurrency)) {
      console.error("Bachs amount or currency did not match the stored charge", {
        txRef,
        paidAmount,
        expectedAmount,
        paidCurrency,
        expectedCurrency,
      });
      return json({ received: true, fulfilled: false, reason: "amount_mismatch" });
    }

    const paymentType = String(storedMeta.type || txRef.split("_")[0] || "");
    const chargeId = readString(data, "charge_id") || readString(session, "charge_id") || checkoutId;

    if (paymentType === "form") {
      const { error: formError } = await supabase
        .from("wallet_transactions")
        .update({
          status: "completed",
          gateway_transaction_id: chargeId,
          gateway_provider_reference: checkoutId,
        })
        .eq("id", walletTx.id)
        .eq("status", "pending");
      if (formError) {
        console.error("Failed to complete form payment:", formError.message);
        return json({ error: "Could not record form payment" }, 500);
      }
      return json({ received: true, fulfilled: true });
    }

    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const purchaserEmail = readString(storedMeta, "purchaser_email");
    const purchaserName = readString(storedMeta, "purchaser_name");
    const fulfillResponse = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/flutterwave-webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceKey}`,
        "x-internal-gateway": "bachs",
      },
      body: JSON.stringify({
        event: "bachs.payment.succeeded",
        data: {
          tx_ref: txRef,
          id: chargeId,
          flw_ref: checkoutId,
          amount: Number(paidAmount),
          currency: paidCurrency,
          status: "successful",
          payment_type: "card",
          gateway_label: "Bachs",
          customer: {
            email: purchaserEmail,
            name: purchaserName || "Customer",
          },
          meta: storedMeta,
        },
      }),
    });

    if (!fulfillResponse.ok) {
      const failure = await fulfillResponse.text();
      console.error("Payment fulfillment failed:", fulfillResponse.status, failure.slice(0, 300));
      return json({ error: "Fulfillment failed" }, 500);
    }

    return json({ received: true, fulfilled: true });
  } catch (error) {
    console.error("Bachs webhook error:", error instanceof Error ? error.message : error);
    return json({ error: "Webhook processing failed" }, 500);
  }
});
