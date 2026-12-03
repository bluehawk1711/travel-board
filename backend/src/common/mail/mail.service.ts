import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

interface TransactionalEmail {
  subject: string;
  body: string;
  action: string;
  url: URL;
  footnote: string;
}

@Injectable()
export class MailService {
  private readonly resend: Resend | null;
  private readonly from: string;
  private readonly replyTo?: string;
  private readonly appWebUrl?: string;
  private readonly logger = new Logger(MailService.name);

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('RESEND_API_KEY');
    this.resend = apiKey ? new Resend(apiKey) : null;
    this.from = config.get<string>(
      'MAIL_FROM',
      'Outscout <noreply@outscout.app>',
    );
    this.replyTo = config.get<string>('MAIL_REPLY_TO') || undefined;
    this.appWebUrl =
      config.get<string>('APP_WEB_URL') || config.get<string>('FRONTEND_URL');
  }

  async sendPasswordResetEmail(to: string, token: string, frontendUrl: string) {
    const url = new URL('/reset-password', this.appWebUrl ?? frontendUrl);
    url.hash = new URLSearchParams({ token }).toString();
    return this.send(to, {
      subject: 'Reset your Outscout password',
      body: 'Use this link to choose a new password. It expires in one hour and can be used once.',
      action: 'Reset password',
      url,
      footnote:
        'If you did not request a password reset, you can ignore this email.',
    });
  }

  async sendWelcomeEmail(to: string, name: string) {
    const url = new URL('/', this.appWebUrl ?? 'http://localhost:3000');
    return this.send(to, {
      subject: 'Welcome to Outscout',
      body: `Hi ${name}, explore a destination or create a board for your next trip.`,
      action: 'Explore Outscout',
      url,
      footnote: 'You received this email after creating an Outscout account.',
    });
  }

  async sendBoardInvitationEmail(
    to: string,
    token: string,
    boardName: string,
    sender: string,
  ) {
    const url = new URL(
      '/boards/invite',
      this.appWebUrl ?? 'http://localhost:3000',
    );
    url.hash = new URLSearchParams({ token }).toString();
    return this.send(to, {
      subject: 'You’re invited to an Outscout board',
      body: `${sender} invited you to join ${boardName}. Accept within seven days using the account for this email address.`,
      action: 'Open invitation',
      url,
      footnote:
        'If you did not expect this invitation, you can ignore this email.',
    });
  }

  private async send(to: string, email: TransactionalEmail): Promise<boolean> {
    if (!this.resend) {
      this.logger.debug(
        'Transactional email skipped because Resend is unconfigured.',
      );
      return false;
    }
    const url = email.url.href;
    try {
      const { data, error } = await this.resend.emails.send({
        from: this.from,
        replyTo: this.replyTo,
        to,
        subject: email.subject,
        text: `${email.subject}\n\n${email.body}\n\n${email.action}: ${url}\n\n${email.footnote}`,
        html: `
          <div style="background:#faf8f3;color:#111111;padding:32px 16px;font-family:Arial,sans-serif">
            <div style="max-width:520px;margin:auto;background:#fff;padding:28px;border:1px solid #ede6d9;border-radius:12px">
              <p style="font-weight:700;margin:0 0 24px">Outscout</p>
              <h1 style="font-size:24px;line-height:1.25;margin:0 0 12px">${escapeHtml(email.subject)}</h1>
              <p style="font-size:16px;line-height:1.6;margin:0 0 20px">${escapeHtml(email.body)}</p>
              <a href="${escapeHtml(url)}" style="display:inline-block;background:#e58b68;color:#1a0f0a;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">${escapeHtml(email.action)}</a>
              <p style="color:#6b6660;font-size:13px;line-height:1.55;margin:24px 0 0">${escapeHtml(email.footnote)}</p>
            </div>
          </div>`,
      });
      if (error || !data) {
        this.logger.warn('Resend did not accept a transactional email.');
        return false;
      }
      return true;
    } catch {
      this.logger.warn('Transactional email could not reach Resend.');
      return false;
    }
  }
}
