import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const ZEPTOMAIL_API_KEY = Deno.env.get("ZEPTOMAIL_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface ReplyRequest {
  contactMessageId: string;
  subject: string;
  body: string;
}

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const textToHtml = (text: string) => escapeHtml(text).replace(/\n/g, "<br>");

const sendZeptoEmail = async (
  to: string,
  toName: string,
  subject: string,
  html: string,
) => {
  const apiKey = ZEPTOMAIL_API_KEY?.startsWith("Zoho-enczapikey")
    ? ZEPTOMAIL_API_KEY
    : `Zoho-enczapikey ${ZEPTOMAIL_API_KEY}`;

  const response = await fetch("https://api.zeptomail.com/v1.1/email", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: apiKey,
    },
    body: JSON.stringify({
      from: { address: "info@useqiv.com", name: "USEQIV Support" },
      to: [{ email_address: { address: to, name: toName } }],
      reply_to: [{ address: "info@useqiv.com", name: "USEQIV Support" }],
      subject,
      htmlbody: html,
    }),
  });

  const responseText = await response.text();
  if (!responseText || responseText.trim() === "") {
    if (response.ok) return { success: true };
    throw new Error(`ZeptoMail error: ${response.status} ${response.statusText}`);
  }
  const data = JSON.parse(responseText);
  if (!response.ok) throw new Error(data.message || "Failed to send email");
  return data;
};

const buildReplyHtml = (
  recipientName: string,
  originalSubject: string,
  originalMessage: string,
  replyHtml: string,
) => `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin: 0; padding: 0; background-color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #ffffff;">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 560px;">
          <tr>
            <td style="padding-bottom: 20px;">
              <img src="https://useqiv.com/logo.png" alt="Useqiv" height="32" style="height: 32px; width: auto;" />
            </td>
          </tr>
          <tr>
            <td style="padding-bottom: 24px;">
              <p style="margin: 0; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600;">Reply from USEQIV Support</p>
            </td>
          </tr>
          <tr>
            <td>
              <p style="margin: 0 0 16px; font-size: 16px; font-weight: 600; color: #111827;">Hi ${escapeHtml(recipientName)},</p>
              <p style="margin: 0; font-size: 15px; color: #374151; line-height: 1.6;">${replyHtml}</p>
            </td>
          </tr>
          <tr>
            <td style="padding-top: 28px; border-top: 1px solid #e5e7eb; margin-top: 24px;">
              <p style="margin: 24px 0 8px; font-size: 12px; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.4px;">Your original message</p>
              <p style="margin: 0 0 6px; font-size: 13px; color: #6b7280;"><strong>Subject:</strong> ${escapeHtml(originalSubject)}</p>
              <p style="margin: 0; font-size: 13px; color: #6b7280; line-height: 1.5; white-space: pre-wrap;">${escapeHtml(originalMessage)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding-top: 32px;">
              <p style="margin: 0; font-size: 12px; color: #9ca3af; text-align: center;">© ${new Date().getFullYear()} Useqiv · info@useqiv.com</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

async function verifyAdmin(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return {
      error: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: { user }, error: userError } = await anonClient.auth.getUser(
    authHeader.replace("Bearer ", ""),
  );

  if (userError || !user) {
    return {
      error: new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data: roleData } = await serviceClient
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .eq("role", "admin")
    .maybeSingle();

  if (!roleData) {
    return {
      error: new Response(JSON.stringify({ error: "Not an admin" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  return { user, serviceClient };
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    if (!ZEPTOMAIL_API_KEY) {
      throw new Error("ZEPTOMAIL_API_KEY is not configured");
    }

    const auth = await verifyAdmin(req);
    if (auth.error) return auth.error;
    const { user, serviceClient } = auth;

    const body: ReplyRequest = await req.json();
    const contactMessageId = body.contactMessageId?.trim();
    const subject = body.subject?.trim();
    const replyBody = body.body?.trim();

    if (!contactMessageId || !subject || !replyBody) {
      return new Response(
        JSON.stringify({ error: "contactMessageId, subject, and body are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (subject.length > 200) {
      return new Response(JSON.stringify({ error: "Subject must be 200 characters or less" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (replyBody.length > 10000) {
      return new Response(JSON.stringify({ error: "Reply must be 10,000 characters or less" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: contactMessage, error: fetchError } = await serviceClient
      .from("contact_messages")
      .select("id, name, email, subject, message, status")
      .eq("id", contactMessageId)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!contactMessage) {
      return new Response(JSON.stringify({ error: "Contact message not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await sendZeptoEmail(
      contactMessage.email,
      contactMessage.name || "there",
      subject,
      buildReplyHtml(
        contactMessage.name || "there",
        contactMessage.subject,
        contactMessage.message,
        textToHtml(replyBody),
      ),
    );

    const { error: replyInsertError } = await serviceClient
      .from("contact_message_replies")
      .insert({
        contact_message_id: contactMessage.id,
        admin_id: user.id,
        subject,
        body: replyBody,
      });

    if (replyInsertError) throw replyInsertError;

    if (contactMessage.status !== "archived") {
      const { error: updateError } = await serviceClient
        .from("contact_messages")
        .update({ status: "replied" })
        .eq("id", contactMessage.id);

      if (updateError) throw updateError;
    }

    try {
      await serviceClient.from("admin_activity_logs").insert({
        admin_id: user.id,
        action_type: "contact_message_reply",
        entity_type: "contact_message",
        entity_id: contactMessage.id,
        description: `Replied to contact message from ${contactMessage.email}`,
        metadata: {
          to: contactMessage.email,
          subject,
        },
      });
    } catch (logError) {
      console.error("Failed to write admin activity log:", logError);
    }

    return new Response(
      JSON.stringify({ success: true, emailedTo: contactMessage.email }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Internal server error";
    console.error("Error sending contact reply:", error);
    return new Response(JSON.stringify({ error: errMsg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
};

serve(handler);
