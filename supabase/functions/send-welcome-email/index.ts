import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const ZEPTOMAIL_API_KEY = Deno.env.get("ZEPTOMAIL_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface WelcomeEmailRequest {
  userId: string;
  email: string;
  fullName?: string;
  accountType?: "user" | "organization" | "influencer";
}

async function sendZeptoEmail(to: string, toName: string, subject: string, html: string) {
  const apiKey = ZEPTOMAIL_API_KEY?.startsWith("Zoho-enczapikey")
    ? ZEPTOMAIL_API_KEY
    : `Zoho-enczapikey ${ZEPTOMAIL_API_KEY}`;

  const response = await fetch("https://api.zeptomail.com/v1.1/email", {
    method: "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "Authorization": apiKey,
    },
    body: JSON.stringify({
      from: { address: "noreply@useqiv.com", name: "Useqiv" },
      to: [{ email_address: { address: to, name: toName } }],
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
}

function emailShell(bodyRows: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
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
          ${bodyRows}
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding-top: 24px;">
              <p style="margin: 0; font-size: 12px; color: #9ca3af; text-align: center; line-height: 1.5;">
                Questions? <a href="mailto:support@useqiv.com" style="color: #6b7280; text-decoration: none;">support@useqiv.com</a><br>
                <a href="https://www.useqiv.com" style="color: #6b7280; text-decoration: none;">www.useqiv.com</a><br>
                © ${new Date().getFullYear()} Useqiv
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildUserWelcomeEmailHtml(name: string): string {
  const opportunities = [
    {
      title: "Discover Events",
      description: "Explore exciting events and purchase tickets to experiences you don't want to miss.",
    },
    {
      title: "Vote and Participate",
      description: "Support your favourite contestants, participate in competitions and make your voice count.",
    },
    {
      title: "Support Campaigns",
      description: "Contribute to crowdfunding initiatives and help bring great ideas and projects to life.",
    },
    {
      title: "Stay Connected",
      description: "Access activities, opportunities and campaigns from different organisations in one place.",
    },
    {
      title: "Enjoy More Opportunities",
      description: "Discover new experiences and become an active part of a growing community.",
    },
  ];

  return emailShell(`
          <tr>
            <td style="padding-bottom: 24px;">
              <p style="margin: 0; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600;">Welcome to USEQIV</p>
            </td>
          </tr>
          <tr>
            <td>
              <p style="margin: 0 0 16px; font-size: 20px; font-weight: 600; color: #111827;">Dear ${escapeHtml(name)},</p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Welcome to USEQIV! We're excited to have you join our growing community.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                USEQIV is your gateway to discovering exciting experiences, participating in opportunities and connecting with activities that matter to you.
              </p>
              <p style="margin: 0 0 24px; font-size: 15px; color: #374151; line-height: 1.6;">
                Whether you love attending events, supporting your favourite contestants, participating in competitions or contributing to meaningful campaigns, USEQIV gives you a simple and convenient way to get involved.
              </p>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0;">
              <p style="margin: 0 0 16px; font-size: 14px; font-weight: 600; color: #111827;">With USEQIV, you can:</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                ${opportunities.map((item) => `
                <tr>
                  <td style="padding: 10px 0; color: #374151; font-size: 14px; line-height: 1.5;">
                    <strong>${item.title}:</strong> ${item.description}
                  </td>
                </tr>
                `).join("")}
              </table>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0;">
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                We believe great experiences are better when everyone has the opportunity to participate. That's why we're building USEQIV to make participation easier, more accessible and more rewarding.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Your journey starts here. Explore the platform, discover what's happening and get involved.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Thank you for being part of USEQIV. We're glad to have you with us!
              </p>
              <p style="margin: 0 0 24px; font-size: 15px; color: #374151; line-height: 1.6; font-style: italic;">
                Discover. Participate. Connect. Experience.
              </p>
              <p style="margin: 0 0 4px; font-size: 15px; color: #111827; line-height: 1.6;">
                Warm regards,
              </p>
              <p style="margin: 0; font-size: 15px; font-weight: 600; color: #111827; line-height: 1.6;">
                The USEQIV Team
              </p>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0; text-align: center;">
              <a href="https://www.useqiv.com/dashboard" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 600; font-size: 15px;">
                Start Exploring
              </a>
            </td>
          </tr>
  `);
}

function buildOrganisationWelcomeEmailHtml(name: string): string {
  const opportunities = [
    {
      title: "Create and Manage Events",
      description: "Organise events, sell tickets and manage attendees seamlessly.",
    },
    {
      title: "Launch Contests and Voting",
      description: "Host competitions, engage participants and manage voting activities.",
    },
    {
      title: "Raise Funds",
      description: "Create crowdfunding campaigns and mobilise support for your projects and initiatives.",
    },
    {
      title: "Collect Information",
      description: "Build forms to gather registrations, applications, feedback and other submissions.",
    },
    {
      title: "Expand Your Reach",
      description: "Work with influencers who can promote your activities, attract new audiences and drive participation.",
    },
  ];

  return emailShell(`
          <tr>
            <td style="padding-bottom: 24px;">
              <p style="margin: 0; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600;">Welcome to USEQIV</p>
            </td>
          </tr>
          <tr>
            <td>
              <p style="margin: 0 0 16px; font-size: 20px; font-weight: 600; color: #111827;">Dear ${escapeHtml(name)},</p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Welcome to USEQIV! We are delighted to have you join our growing community of organisations, businesses, event organisers and brands.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Thank you for choosing USEQIV as your platform for creating opportunities, engaging audiences and turning ideas into meaningful experiences.
              </p>
              <p style="margin: 0 0 24px; font-size: 15px; color: #374151; line-height: 1.6;">
                USEQIV is designed to make it easier for organisations to create, manage and monetise activities through a range of powerful tools, including event ticketing, contests and voting, crowdfunding, online forms and influencer-driven promotions.
              </p>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0;">
              <p style="margin: 0 0 16px; font-size: 14px; font-weight: 600; color: #111827;">With USEQIV, you have the opportunity to:</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                ${opportunities.map((item) => `
                <tr>
                  <td style="padding: 10px 0; color: #374151; font-size: 14px; line-height: 1.5;">
                    <strong>${item.title}:</strong> ${item.description}
                  </td>
                </tr>
                `).join("")}
              </table>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0;">
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Our goal is to provide you with the tools and opportunities to manage your activities more efficiently, connect with your audience and unlock new possibilities for growth.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                As an organisation on USEQIV, you are more than just a platform user; you are an important part of the community we are building.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                We encourage you to explore your dashboard, set up your organisation profile, and start creating opportunities.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Once again, welcome to USEQIV. We look forward to being part of your journey.
              </p>
              <p style="margin: 0 0 24px; font-size: 15px; color: #374151; line-height: 1.6; font-style: italic;">
                Let's create opportunities. Let's build experiences. Let's make things happen.
              </p>
              <p style="margin: 0 0 4px; font-size: 15px; color: #111827; line-height: 1.6;">
                Warm regards,
              </p>
              <p style="margin: 0; font-size: 15px; font-weight: 600; color: #111827; line-height: 1.6;">
                The USEQIV Team
              </p>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0; text-align: center;">
              <a href="https://www.useqiv.com/org/dashboard" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 600; font-size: 15px;">
                Go to Organisation Dashboard
              </a>
            </td>
          </tr>
  `);
}

function buildInfluencerWelcomeEmailHtml(name: string): string {
  const opportunities = [
    {
      title: "Discover Promotion Opportunities",
      description: "Explore campaigns and activities from organisations looking to reach wider audiences.",
    },
    {
      title: "Promote and Earn",
      description: "Share your unique referral links and earn commissions from qualifying referrals and transactions.",
    },
    {
      title: "Track Your Performance",
      description: "Monitor clicks, referrals, conversions and your promotional performance.",
    },
    {
      title: "Grow Your Earnings",
      description: "Build your promotional portfolio and take advantage of new earning opportunities.",
    },
    {
      title: "Connect with Organisations",
      description: "Discover potential partnerships with brands, businesses, event organisers and other organisations.",
    },
  ];

  return emailShell(`
          <tr>
            <td style="padding-bottom: 24px;">
              <p style="margin: 0; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600;">Welcome to USEQIV</p>
            </td>
          </tr>
          <tr>
            <td>
              <p style="margin: 0 0 16px; font-size: 20px; font-weight: 600; color: #111827;">Dear ${escapeHtml(name)},</p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Welcome to USEQIV! We're excited to have you join our growing community of creators, promoters and digital influencers.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                At USEQIV, we believe that influence goes beyond having an audience. It's about creating connections, inspiring action and helping people discover opportunities that matter.
              </p>
              <p style="margin: 0 0 24px; font-size: 15px; color: #374151; line-height: 1.6;">
                As an influencer on USEQIV, you have the opportunity to turn your reach and creativity into meaningful partnerships and earnings by promoting events, contests, crowdfunding campaigns and other activities hosted on our platform.
              </p>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0;">
              <p style="margin: 0 0 16px; font-size: 14px; font-weight: 600; color: #111827;">With USEQIV, you can:</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                ${opportunities.map((item) => `
                <tr>
                  <td style="padding: 10px 0; color: #374151; font-size: 14px; line-height: 1.5;">
                    <strong>${item.title}:</strong> ${item.description}
                  </td>
                </tr>
                `).join("")}
              </table>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0;">
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Whether you're an established influencer, content creator, social media personality or someone with an engaged online community, USEQIV gives you the opportunity to make your influence count.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                We encourage you to complete your profile, explore available campaigns and start sharing opportunities with your audience.
              </p>
              <p style="margin: 0 0 16px; font-size: 15px; color: #374151; line-height: 1.6;">
                Thank you for choosing USEQIV. We look forward to seeing the impact you create and the opportunities you unlock.
              </p>
              <p style="margin: 0 0 24px; font-size: 15px; color: #374151; line-height: 1.6; font-style: italic;">
                Your Influence. Your Reach. Your Rewards.
              </p>
              <p style="margin: 0 0 4px; font-size: 15px; color: #111827; line-height: 1.6;">
                Warm regards,
              </p>
              <p style="margin: 0; font-size: 15px; font-weight: 600; color: #111827; line-height: 1.6;">
                The USEQIV Team
              </p>
            </td>
          </tr>
          <tr>
            <td style="border-top: 1px solid #e5e7eb; padding: 24px 0; text-align: center;">
              <a href="https://www.useqiv.com/influencer" style="display: inline-block; background-color: #111827; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 600; font-size: 15px;">
                Go to Influencer Dashboard
              </a>
            </td>
          </tr>
  `);
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!ZEPTOMAIL_API_KEY) {
      throw new Error("ZEPTOMAIL_API_KEY is not configured");
    }

    const { userId, email, fullName, accountType }: WelcomeEmailRequest = await req.json();
    if (!email) throw new Error("email is required");

    let profileName = (fullName || "").trim();
    if (!profileName && userId && SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
      const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", userId)
        .maybeSingle();
      profileName = (profile?.full_name || "").trim();
    }

    const recipientName =
      profileName ||
      email.split("@")[0] ||
      (accountType === "organization"
        ? "Organisation"
        : accountType === "influencer"
        ? "Influencer"
        : "User");

    let html: string;
    if (accountType === "organization") {
      html = buildOrganisationWelcomeEmailHtml(recipientName);
    } else if (accountType === "influencer") {
      html = buildInfluencerWelcomeEmailHtml(recipientName);
    } else {
      html = buildUserWelcomeEmailHtml(recipientName);
    }

    const subject = "Welcome to USEQIV";

    await sendZeptoEmail(email, recipientName, subject, html);
    console.log(`Welcome email (${accountType || "user"}) sent to ${email}`);

    return new Response(
      JSON.stringify({ success: true, message: "Welcome email sent" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in send-welcome-email function:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};

serve(handler);
