import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type TicketLookupRequest = {
  tx_ref: string;
};

function resolveGatewayLabel(
  paymentMetadata: Record<string, unknown>,
  paymentMethod?: string | null,
): string {
  const fromMeta = paymentMetadata.gateway;
  if (typeof fromMeta === "string" && fromMeta.trim()) {
    const normalized = fromMeta.trim().toLowerCase();
    if (normalized === "bachs") return "Bachs";
    if (normalized === "flutterwave") return "Flutterwave";
    return fromMeta.trim();
  }

  if (typeof paymentMethod === "string" && paymentMethod.trim()) {
    const method = paymentMethod.trim().toLowerCase();
    if (method.startsWith("bachs")) return "Bachs";
    if (method.startsWith("flutterwave")) return "Flutterwave";
    const beforeParen = paymentMethod.split("(")[0]?.trim();
    if (beforeParen) return beforeParen;
  }

  return "Payment";
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { tx_ref } = (await req.json()) as TicketLookupRequest;

    if (!tx_ref || typeof tx_ref !== "string") {
      return new Response(JSON.stringify({ error: "Missing tx_ref" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const { data: walletTx, error: walletTxError } = await supabase
      .from("wallet_transactions")
      .select(
        "id, status, amount, currency, reference_id, gateway_transaction_id, gateway_provider_reference, payment_metadata",
      )
      .eq("reference_id", tx_ref)
      .maybeSingle();

    if (walletTxError) {
      return new Response(JSON.stringify({ error: walletTxError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let ticketQuery = supabase
      .from("tickets")
      .select(
        `
        id,
        qr_code,
        guest_name,
        guest_email,
        quantity,
        payment_method,
        payment_reference_id,
        event:events(title, venue, event_date),
        ticket_type:ticket_types(name)
      `,
      );

    if (walletTx?.id) {
      ticketQuery = ticketQuery.eq("transaction_id", walletTx.id);
    } else {
      ticketQuery = ticketQuery.eq("payment_reference_id", tx_ref);
    }

    const { data: ticket, error: ticketError } = await ticketQuery.maybeSingle();

    if (ticketError) {
      return new Response(JSON.stringify({ error: ticketError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const meta =
      walletTx?.payment_metadata && typeof walletTx.payment_metadata === "object"
        ? (walletTx.payment_metadata as Record<string, unknown>)
        : {};
    const gatewayLabel = resolveGatewayLabel(meta, ticket?.payment_method);

    return new Response(
      JSON.stringify({
        data: ticket,
        payment_status: ticket ? "fulfilled" : walletTx?.status ?? "unknown",
        wallet_transaction_id: walletTx?.id ?? null,
        transaction_reference:
          ticket?.payment_reference_id || walletTx?.reference_id || tx_ref,
        gateway_transaction_id: walletTx?.gateway_transaction_id ?? null,
        gateway_provider_reference: walletTx?.gateway_provider_reference ?? null,
        gateway_label: gatewayLabel,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
