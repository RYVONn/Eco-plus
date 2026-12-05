import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /**
   * Sends an email through the configured webhook (an n8n workflow): POST {channel: "email", to, text, subject}.
   * Without a webhook the text is only logged (development).
   */
  async send(to: string, text: string, subject: string): Promise<void> {
    const url = this.config.get('SMS_WEBHOOK_URL', { infer: true });
    if (!url) {
      this.log.log(`Email to ${to}: ${text}`);
      return;
    }
    const token = this.config.get('SMS_WEBHOOK_TOKEN', { infer: true });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ channel: 'email', to, text, subject }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Mail webhook answered ${res.status}`);
  }
}
