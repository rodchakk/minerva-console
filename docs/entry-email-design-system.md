# ENTRY transactional email design system

Approved visual baseline: Welcome V2.2 and Password Reset V1, 2026-12-17.

The original ENTRY PNG is derived solely from minerva-webpage/public/brand/entry-logo-horizontal-transparent4.png (source blob 21b4fc623d38e5ea9943402f96a5465157f7b7ca). Its transparent canvas was cropped and resized to 556×158; no redesign. Served at https://console.minervatechs.com/branding/entry-email-logo.png.

Activation: Console renderer in features/entry/activation/emailActions.ts, existing subject/PIN/recipient/link/expiry and delivery metadata unchanged. Plain-text companion included. No new PIN is generated. Do not enable link tracking for credential-bearing links; verify current Resend settings separately.

Password reset: templates/entry/auth/recovery.html is the Supabase Auth recovery template candidate. It is NOT automatically deployed by this repository. Before applying, export existing live Recovery subject/body, confirm existing template link variable and redirect semantics (standard {{ .ConfirmationURL }}), verify logo URL returns a PNG in production, then replace only the Recovery body via Auth > Email Templates. Keep current subject, token policy, recovery redirect and SMTP settings. Test with a dedicated Paradis test account, including both links, and Gmail/Outlook/Apple Mail where available. Rollback: restore original recovery body and revert the Console commit. Do not send to residents for QA.

Do not change the separate campaign worker without confirming its active scope and authorization. It uses its own renderer.
