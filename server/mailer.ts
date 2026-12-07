import nodemailer from 'nodemailer';
import type { EmailDispatchStatus } from '../src/types/campus.ts';

export interface EmailSendResult {
  status: EmailDispatchStatus;
  detail: string;
}

function getResendConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from =
    process.env.RESEND_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    'FindIt AI <onboarding@resend.dev>';
  if (!apiKey) return null;
  return { apiKey, from };
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim() || user || 'FindIt AI <no-reply@campus.edu>';

  if (!host || !user || !pass) {
    return null;
  }
  return { host, port, user, pass, from };
}

export function isEmailProviderConfigured(): boolean {
  return getResendConfig() !== null || getSmtpConfig() !== null;
}

export function isSmtpConfigured(): boolean {
  return isEmailProviderConfigured();
}

async function dispatchOutboundEmail(input: {
  toEmail: string;
  subject: string;
  text: string;
}): Promise<EmailSendResult> {
  const resend = getResendConfig();
  if (resend) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resend.from,
          to: [input.toEmail],
          subject: input.subject,
          text: input.text,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!response.ok) {
        return {
          status: 'failed',
          detail: data.message || `Resend returned HTTP ${response.status}`,
        };
      }
      return {
        status: 'sent',
        detail: `Email sent via Resend (${data.id || 'dispatched'})`,
      };
    } catch (err) {
      return {
        status: 'failed',
        detail: err instanceof Error ? err.message : 'Resend delivery failed.',
      };
    }
  }

  const smtp = getSmtpConfig();
  if (smtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
      });

      const info = await transporter.sendMail({
        from: smtp.from,
        to: input.toEmail,
        subject: input.subject,
        text: input.text,
      });

      return {
        status: 'sent',
        detail: `Email sent via SMTP (${info.messageId})`,
      };
    } catch (err) {
      return {
        status: 'failed',
        detail: err instanceof Error ? err.message : 'SMTP delivery failed.',
      };
    }
  }

  return {
    status: 'in_app_only',
    detail:
      'In-app notification delivered. Add RESEND_API_KEY or SMTP_* credentials in Settings > Secrets for external email delivery.',
  };
}

export async function sendAvailabilityEmail(input: {
  toEmail: string;
  recipientName: string | null;
  lostReportId: string;
  lostItemName: string;
  foundItemId: string;
  foundItemName: string;
  foundLocation: string;
  foundDate: string;
  matchScore: number;
  explanation: string;
}): Promise<EmailSendResult> {
  const appUrl = process.env.APP_URL?.trim() || 'http://localhost:3000';
  const greeting = input.recipientName ? `Hi ${input.recipientName},` : 'Hello,';

  const textBody = [
    greeting,
    '',
    `Good news from FindIt AI! An approved found item matching your missing-item report (${input.lostReportId}: "${input.lostItemName}") is now available.`,
    '',
    `Found Item: ${input.foundItemName} (${input.foundItemId})`,
    `Location: ${input.foundLocation}`,
    `Found Date: ${input.foundDate}`,
    `Estimated Relevance: ${input.matchScore}/100`,
    `Match Summary: ${input.explanation}`,
    '',
    `Next step: Open FindIt AI (${appUrl}) and sign in or use Reference ID ${input.lostReportId} with your email (${input.toEmail}) to inspect the item and submit an ownership claim.`,
    '',
    'Note: AI matches are estimated relevance suggestions, not proof of ownership. Campus staff will verify private ownership details before releasing the item.',
  ].join('\n');

  return dispatchOutboundEmail({
    toEmail: input.toEmail,
    subject: `[FindIt AI] Possible match found for "${input.lostItemName}" (${input.lostReportId})`,
    text: textBody,
  });
}

export async function sendClaimDecisionEmail(input: {
  toEmail: string;
  recipientName: string;
  claimId: string;
  foundItemId: string;
  foundItemName: string;
  foundLocation: string;
  decision: 'approved' | 'rejected';
  pickupCode: string | null;
  adminNotes: string | null;
}): Promise<EmailSendResult> {
  const subject =
    input.decision === 'approved'
      ? `[FindIt AI] Claim ${input.claimId} Approved — Pickup Code Inside`
      : `[FindIt AI] Update on Claim ${input.claimId}`;

  const textBody =
    input.decision === 'approved'
      ? [
          `Hi ${input.recipientName},`,
          '',
          `Your ownership claim (${input.claimId}) for ${input.foundItemName} (${input.foundItemId}) has been approved.`,
          `Pickup Location: ${input.foundLocation}`,
          `In-Person Pickup Handshake Code: ${input.pickupCode}`,
          input.adminNotes ? `Administrator Note: ${input.adminNotes}` : '',
          '',
          'Please bring your official Student or Staff Photo ID along with this Pickup Code to complete handover.',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `Hi ${input.recipientName},`,
          '',
          `Your claim (${input.claimId}) for ${input.foundItemName} (${input.foundItemId}) could not be approved.`,
          input.adminNotes ? `Administrator Note: ${input.adminNotes}` : '',
        ]
          .filter(Boolean)
          .join('\n');

  return dispatchOutboundEmail({
    toEmail: input.toEmail,
    subject,
    text: textBody,
  });
}

export async function sendFoundReportDecisionEmail(input: {
  toEmail: string;
  recipientName: string | null;
  foundItemId: string;
  foundItemName: string;
  decision: 'approved' | 'rejected';
  rejectionReason: string | null;
}): Promise<EmailSendResult> {
  const subject =
    input.decision === 'approved'
      ? `[FindIt AI] Found Item Report ${input.foundItemId} Approved`
      : `[FindIt AI] Found Item Report ${input.foundItemId} Update`;

  const text =
    input.decision === 'approved'
      ? [
          `Hi ${input.recipientName || 'Finder'},`,
          '',
          `Thank you! Your found item report (${input.foundItemId}: "${input.foundItemName}") has been approved by campus staff and published for owner matching.`,
        ].join('\n')
      : [
          `Hi ${input.recipientName || 'Finder'},`,
          '',
          `Your found item report (${input.foundItemId}: "${input.foundItemName}") was not published.`,
          input.rejectionReason ? `Reason: ${input.rejectionReason}` : '',
        ]
          .filter(Boolean)
          .join('\n');

  return dispatchOutboundEmail({
    toEmail: input.toEmail,
    subject,
    text,
  });
}
