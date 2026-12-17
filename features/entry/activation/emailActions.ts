"use server";

import { revalidatePath } from "next/cache";
import { Resend } from "resend";
import { requireSuperadmin } from "@/features/auth/requireSuperadmin";
import { generateActivationPins } from "@/features/entry/activation/pinActions";
import {
  getEntryPreviewReadOnlyError,
  getResidentFacingBaseUrl,
} from "@/features/entry/deploymentBoundary";
import { createClient } from "@/lib/supabase/server";

type ActivationInviteEmailInput = {
  activationLink: string;
  communityName: string;
  pin: string;
  residentName: string;
  unitLabel: string;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildActivationInviteEmail(
  input: ActivationInviteEmailInput,
  locale: "es" = "es",
) {
  const communityName = escapeHtml(input.communityName);
  const residentName = escapeHtml(input.residentName || "residente");
  const unitLabel = escapeHtml(input.unitLabel || "-");
  const activationLink = escapeHtml(input.activationLink);
  const pin = escapeHtml(input.pin);

  switch (locale) {
    case "es":
    default:
      return {
        subject: `Activa tu cuenta de ENTRY - ${input.communityName}`,
        html: `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>Activa tu cuenta de ENTRY</title>
<style>
:root{color-scheme:dark;supported-color-schemes:dark}
*{box-sizing:border-box}
body{margin:0;background:#e9e9ef;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;color:#f5f4fb}
a{color:inherit}
.frame{width:100%;max-width:480px;table-layout:fixed;background:#0c0d21;border-radius:18px;overflow:hidden}
.inset{padding-left:34px;padding-right:34px}
.store-link:hover{background:#252641!important}
.activate:hover{background:#6348db!important}
@media(max-width:520px){.outer{padding:12px 10px!important}.inset{padding-left:23px!important;padding-right:23px!important}.headline{font-size:27px!important}.frame{border-radius:14px!important}.code{font-size:43px!important;letter-spacing:8px!important;padding-left:8px!important}.store-label{font-size:15px!important}.step-text{font-size:12px!important}}
@media(max-width:350px){.inset{padding-left:17px!important;padding-right:17px!important}.headline{font-size:24px!important}.code{font-size:37px!important;letter-spacing:6px!important;padding-left:6px!important}}
</style>
</head>
<body style="margin:0;background:#e9e9ef;font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">Tu cuenta está lista. Actívala con tu PIN y descarga la aplicación.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#e9e9ef;"><tr><td class="outer" align="center" style="padding:28px 12px;">
<!--[if mso]><table role="presentation" width="480"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="frame" bgcolor="#0c0d21" style="max-width:480px;table-layout:fixed;background:#0c0d21;border-radius:18px;overflow:hidden;">
<tr><td bgcolor="#5539cc" align="center" class="inset" style="background:#5539cc;padding:15px 28px 19px;border-radius:18px 18px 0 0;">
<img src="https://console.minervatechs.com/branding/entry-email-logo.png" alt="ENTRY" width="278" style="display:block;width:278px;max-width:100%;height:auto;margin:0 auto;color:#ffffff;font-size:28px;font-weight:bold;border:0;outline:none;">
<p style="font-size:10px;letter-spacing:2.2px;font-weight:bold;color:#e1d9ff;margin:5px 0 7px;">ACTIVACIÓN DE CUENTA</p>
<h1 class="headline" style="margin:0;font-weight:700;font-size:30px;letter-spacing:-.75px;line-height:1.12;color:#fff;">Tu cuenta está lista.</h1>
</td></tr>
<tr><td class="inset" bgcolor="#0c0d21" style="background:#0c0d21;padding:24px 34px 0;">
<p style="font-size:23px;font-weight:700;color:#f8f7ff;margin:0 0 7px;letter-spacing:-.3px;">Hola, ${residentName}.</p>
<p style="font-size:15px;line-height:1.6;color:#c9c9d9;margin:0 0 20px;">Activa tu cuenta para gestionar tus visitas y accesos desde la aplicación.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #2d2e46;border-bottom:1px solid #2d2e46;"><tr>
<td width="49%" valign="top" style="padding:15px 8px 15px 0;"><p style="margin:0 0 6px;color:#b1b2c6;font-size:11px;letter-spacing:1px;">COMUNIDAD</p><p style="margin:0;color:#f4f3fb;font-weight:600;font-size:15px;line-height:1.45;overflow-wrap:anywhere;">${communityName}</p></td>
<td width="2%" style="padding:0;">&nbsp;</td>
<td width="49%" valign="top" style="padding:15px 0 15px 12px;border-left:1px solid #2d2e46;"><p style="margin:0 0 6px;color:#b1b2c6;font-size:11px;letter-spacing:1px;">UNIDAD</p><p style="margin:0;color:#f4f3fb;font-weight:600;font-size:15px;line-height:1.45;overflow-wrap:anywhere;">${unitLabel}</p></td>
</tr></table>
</td></tr>
<tr><td class="inset" align="center" style="padding:24px 34px 0;background:#0c0d21;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#15172e" style="background:#15172e;border:1px solid #32334c;border-radius:14px;"><tr><td align="center" style="padding:24px 10px 22px;">
<p style="margin:0;color:#b8b9cc;font-size:11px;font-weight:600;letter-spacing:1.8px;">PIN DE ACTIVACIÓN</p>
<p class="code" style="margin:12px 0 9px;padding-left:10px;font-size:50px;line-height:1.1;font-weight:700;letter-spacing:9px;color:#20d39d;font-variant-numeric:tabular-nums;font-family:Arial,Helvetica,sans-serif;">${pin}</p>
<p style="margin:0;color:#b8b9cc;font-size:12px;line-height:1.5;">Válido durante 7 días</p>
</td></tr></table>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:14px;"><tr><td bgcolor="#5539cc" align="center" style="border-radius:10px;"><a class="activate" href="${activationLink}" style="display:block;text-decoration:none;background:#5539cc;border:1px solid #765ee7;color:#fff;font-size:16px;line-height:1.3;font-weight:700;padding:16px 12px;border-radius:10px;">Activar mi cuenta &nbsp;›</a></td></tr></table>
<p style="color:#b9b9cd;font-size:13px;line-height:1.55;margin:12px 3px 0;">Si el botón no funciona, abre ENTRY e ingresa tu PIN manualmente.</p>
</td></tr>
<tr><td class="inset" style="padding:24px 34px 0;background:#0c0d21;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #2d2e46;"><tr><td style="padding-top:21px;">
<h2 style="margin:0 0 7px;font-size:19px;letter-spacing:-.25px;color:#f5f4fb;line-height:1.2;font-weight:700;">¿Aún no tienes la aplicación?</h2>
<p style="font-size:14px;line-height:1.55;color:#b8b9cc;margin:0 0 15px;">Descárgala desde tu tienda oficial.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td width="49%" align="center" bgcolor="#191b32" style="background:#191b32;border:1px solid #3b3d55;border-radius:9px;"><a href="https://apps.apple.com/app/id6763486133" class="store-link" style="display:block;text-decoration:none;padding:13px 3px 14px;border-radius:9px;color:#fff;"><span style="display:block;font-size:12px;color:#c1c2d5;line-height:1.5;">iPhone · iOS</span><span class="store-label" style="display:block;font-size:17px;font-weight:600;line-height:1.4;">App Store</span></a></td>
<td width="2%">&nbsp;</td>
<td width="49%" align="center" bgcolor="#191b32" style="background:#191b32;border:1px solid #3b3d55;border-radius:9px;"><a href="https://play.google.com/store/apps/details?id=com.minervatechnologies.entry" class="store-link" style="display:block;text-decoration:none;padding:13px 3px 14px;border-radius:9px;color:#fff;"><span style="display:block;font-size:12px;color:#c1c2d5;line-height:1.5;">Android</span><span class="store-label" style="display:block;font-size:17px;font-weight:600;line-height:1.4;">Google Play</span></a></td>
</tr></table>
<p style="margin:14px 0 0;text-align:center;font-size:13px;line-height:1.4;"><a style="color:#d5cbff;text-decoration:underline;" href="https://www.minervatechs.com/entry">Ver opciones de descarga en nuestra web</a></p>
</td></tr></table>
</td></tr>
<tr><td class="inset" style="padding:24px 34px 0;background:#0c0d21;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #2d2e46;"><tr>
<td width="33%" valign="top" align="center" style="padding:18px 3px 0;"><span style="display:block;color:#d2c9ff;font-size:18px;line-height:1.3;letter-spacing:1px;font-weight:600;">01</span><p class="step-text" style="font-size:13px;color:#c9cadb;line-height:1.4;margin:5px 0 0;">Descarga<br>la app.</p></td>
<td width="34%" valign="top" align="center" style="padding:18px 3px 0;"><span style="display:block;color:#d2c9ff;font-size:18px;line-height:1.3;letter-spacing:1px;font-weight:600;">02</span><p class="step-text" style="font-size:13px;color:#c9cadb;line-height:1.4;margin:5px 0 0;">Activa<br>tu cuenta.</p></td>
<td width="33%" valign="top" align="center" style="padding:18px 3px 0;"><span style="display:block;color:#d2c9ff;font-size:18px;line-height:1.3;letter-spacing:1px;font-weight:600;">03</span><p class="step-text" style="font-size:13px;color:#c9cadb;line-height:1.4;margin:5px 0 0;">Crea<br>tu contraseña.</p></td>
</tr></table>
<p style="font-size:12px;line-height:1.6;color:#b4b5ca;margin:20px 0 0;text-align:center;"><strong style="font-weight:600;color:#c9cadb;">Tu PIN es personal. No lo compartas.</strong><br>Si no esperabas este correo, contacta a la administración de tu comunidad.</p>
</td></tr>
<tr><td class="inset" align="center" style="background:#0c0d21;padding:22px 34px 27px;border-radius:0 0 18px 18px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #2d2e46;"><tr><td align="center" style="padding-top:17px;"><p style="color:#b4b5ca;font-size:12px;line-height:1.4;margin:0 0 4px;">Powered by <strong style="color:#e4e3ef;font-weight:600;">Minerva Technologies</strong></p><a href="https://www.minervatechs.com" style="color:#b4b5ca;font-size:12px;text-decoration:none;">minervatechs.com</a></td></tr></table></td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`,
        text: `Hola ${input.residentName || "residente"}.\n\nTu cuenta está lista.\nComunidad: ${input.communityName}\nUnidad: ${input.unitLabel || "-"}\nPIN de activación: ${input.pin}\nVálido durante 7 días.\n\nActiva tu cuenta: ${input.activationLink}\nSi el botón no funciona, abre ENTRY e ingresa tu PIN manualmente.\n\nDescarga la aplicación:\nApp Store: https://apps.apple.com/app/id6763486133\nGoogle Play: https://play.google.com/store/apps/details?id=com.minervatechnologies.entry\nhttps://www.minervatechs.com/entry\n\nTu PIN es personal. No lo compartas.\nPowered by Minerva Technologies`,
      };
  }
}

export type SendEmailInviteResult = {
  success: boolean;
  error?: string;
  data?: {
    sent_count: number;
    failed_count: number;
    skipped_count: number;
    metadata_persisted: boolean;
    warning?: string;
    items: Array<{
      queue_id: string;
      email: string;
      status: "sent" | "failed" | "skipped";
      message?: string;
      // Only populated on explicitly requested single-resident activation flows.
      // Never persisted or logged; this is the exact PIN used for the invitation.
      pinForSharing?: string;
    }>;
  };
};

function getSafeQueueUpdateErrorLog(error: unknown) {
  if (!error || typeof error !== "object") {
    return { message: "Unknown Supabase update error" };
  }

  const record = error as Record<string, unknown>;

  return {
    code: typeof record.code === "string" ? record.code : undefined,
    hint: typeof record.hint === "string" ? record.hint : undefined,
    message:
      typeof record.message === "string"
        ? record.message
        : "Unknown Supabase update error",
  };
}

export async function sendActivationEmails(input: {
  communityId: string;
  communityName: string;
  queueIds: string[];
  // Restrict one-time PIN disclosure to explicitly requested single-resident
  // activation screens. Bulk send/resend callers must not receive PINs.
  includePinForSharing?: boolean;
}): Promise<SendEmailInviteResult> {
  const { user } = await requireSuperadmin();
  const previewReadOnlyError = getEntryPreviewReadOnlyError();

  if (previewReadOnlyError) {
    return { success: false, error: previewReadOnlyError };
  }

  const { communityId, communityName, queueIds } = input;
  const sharePinForQueue =
    input.includePinForSharing === true && queueIds.length === 1
      ? queueIds[0]
      : null;

  if (!communityId) {
    return { success: false, error: "No community selected." };
  }

  if (!queueIds.length) {
    return { success: false, error: "No residents selected." };
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      error: "Resend API key is not configured. Please add RESEND_API_KEY to your environment variables.",
    };
  }

  const resend = new Resend(apiKey);
  const supabase = await createClient();

  const recordActivationEmailTelemetry = async (telemetry: {
    durationMs: number;
    providerMessageId?: string | null;
    queueId: string;
    status: "success" | "failed";
  }) => {
    try {
      const { error } = await supabase.rpc("log_system_event", {
        p_actor_id: user.id,
        p_community_id: communityId,
        p_correlation_id: telemetry.queueId,
        p_details: {
          duration_ms: telemetry.durationMs,
          error_code:
            telemetry.status === "failed" ? "ACTIVATION_EMAIL_FAILED" : null,
          provider: "resend",
          provider_message_id: telemetry.providerMessageId ?? null,
          status: telemetry.status,
        },
        p_entity_id: telemetry.queueId,
        p_entity_type: "resident_activation_queue",
        p_event_type:
          telemetry.status === "success"
            ? "ACTIVATION_EMAIL_SENT"
            : "ACTIVATION_EMAIL_FAILED",
        p_message:
          telemetry.status === "success"
            ? "Activation email accepted by provider"
            : "Activation email delivery failed",
        p_module: "notifications",
        p_severity: telemetry.status === "success" ? "INFO" : "ERROR",
        p_source: "minerva_console_activation_email",
        p_user_id: null,
      });

      if (error) {
        console.warn("Activation email telemetry write failed", {
          code: error.code ?? null,
          queueId: telemetry.queueId,
        });
      }
    } catch {
      // Observability is best-effort and must never block activation delivery.
    }
  };

  // 1. Generate or retrieve PINs for all selected users
  const pinResult = await generateActivationPins({ communityId, queueIds });

  if (!pinResult.success) {
    return {
      success: false,
      error: `Failed to prepare activation PINs: ${pinResult.error}`,
    };
  }

  const items = pinResult.data.items;
  const emailResults: NonNullable<SendEmailInviteResult["data"]>["items"] = [];
  const successfullyInvited: Array<{ queueId: string; email: string }> = [];

  let sent_count = 0;
  let failed_count = 0;
  let skipped_count = 0;
  let metadataPersisted = true;
  let metadataWarning: string | undefined;

  const baseUrl = await getResidentFacingBaseUrl();

  // 2. Iterate and send emails
  for (const item of items) {
    if (!item.email || item.activation_method !== "email") {
      skipped_count++;
      emailResults.push({
        queue_id: item.queue_id,
        email: item.email ?? "No email",
        status: "skipped",
        message: "No email address or invalid activation method",
      });
      continue;
    }

    if (item.status === "failed") {
      failed_count++;
      emailResults.push({
        queue_id: item.queue_id,
        email: item.email,
        status: "failed",
        message: item.message || "Failed during PIN generation",
      });
      continue;
    }

    // Never send an invitation with a missing PIN.
    if (item.status !== "pin_generated" || !item.pin) {
      failed_count++;
      emailResults.push({
        queue_id: item.queue_id,
        email: item.email,
        status: "failed",
        message: item.message || "Activation PIN was not generated.",
      });
      continue;
    }

    const sharePin =
      sharePinForQueue === item.queue_id ? item.pin : undefined;
    const activationLink = baseUrl
      ? `${baseUrl}/activate?pin=${item.pin}`
      : `entry://activate?pin=${item.pin}`;
    const emailContent = buildActivationInviteEmail({
      activationLink,
      communityName,
      pin: item.pin ?? "",
      residentName: item.resident_name || "residente",
      unitLabel: item.unit_label || "-",
    });

    const providerStartedAt = Date.now();

    try {
      const { data: resendData, error: resendError } = await resend.emails.send({
        from: "ENTRY <no-reply@minervatechs.com>",
        to: [item.email],
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
      });

      if (resendError) {
        throw new Error(resendError.message);
      }

      await recordActivationEmailTelemetry({
        durationMs: Date.now() - providerStartedAt,
        providerMessageId: resendData?.id ?? null,
        queueId: item.queue_id,
        status: "success",
      });

      sent_count++;
      successfullyInvited.push({ queueId: item.queue_id, email: item.email });
      emailResults.push({
        queue_id: item.queue_id,
        email: item.email,
        status: "sent",
        pinForSharing: sharePin,
      });
    } catch (err) {
      await recordActivationEmailTelemetry({
        durationMs: Date.now() - providerStartedAt,
        queueId: item.queue_id,
        status: "failed",
      });

      failed_count++;
      emailResults.push({
        queue_id: item.queue_id,
        email: item.email,
        status: "failed",
        message: err instanceof Error ? err.message : "Unknown email error",
        // Email failed, but the generated PIN remains usable for manual sharing.
        pinForSharing: sharePin,
      });
    }
  }

  // 3. Persist delivery metadata only while the queue still represents the
  // exact email + freshly generated PIN state that was sent. This compare-and-
  // set guard prevents a concurrent admin email correction from being
  // overwritten back to "invited" after the old address receives a stale PIN.
  if (successfullyInvited.length > 0) {
    try {
      const inviteSentAt = new Date().toISOString();

      for (const delivered of successfullyInvited) {
        const { data: updatedRows, error: queueUpdateError } = await supabase
          .from("resident_activation_queue")
          .update({
            invite_sent_at: inviteSentAt,
            status: "invited",
            updated_at: inviteSentAt,
          })
          .eq("id", delivered.queueId)
          .eq("community_id", communityId)
          .eq("email", delivered.email)
          .eq("status", "pin_generated")
          .select("id");

        if (queueUpdateError || !updatedRows?.length) {
          metadataPersisted = false;
          metadataWarning =
            "Email accepted by Resend, but the activation record changed before invite metadata could be saved. Review the Activation Queue before resending.";

          console.error(
            "Failed guarded resident_activation_queue invite metadata persistence after accepted activation email delivery",
            {
              queueId: delivered.queueId,
              error: queueUpdateError
                ? getSafeQueueUpdateErrorLog(queueUpdateError)
                : { message: "Queue row changed before guarded invite metadata update." },
            },
          );
        }
      }

      revalidatePath("/products/entry/activation");
    } catch (dbErr) {
      metadataPersisted = false;
      metadataWarning =
        "Email accepted by Resend, but ENTRY could not persist invite metadata. Review the Activation Queue before resending.";
      console.error(
        "Failed to persist resident_activation_queue invite metadata after accepted activation email delivery",
        {
          attemptedQueueCount: successfullyInvited.length,
          error: getSafeQueueUpdateErrorLog(dbErr),
        },
      );
    }
  }

  if (metadataWarning) {
    for (const item of emailResults) {
      if (item.status === "sent") {
        item.message = metadataWarning;
      }
    }
  }

  return {
    success: true,
    data: {
      sent_count,
      failed_count,
      skipped_count,
      metadata_persisted: metadataPersisted,
      warning: metadataWarning,
      items: emailResults,
    },
  };
}
