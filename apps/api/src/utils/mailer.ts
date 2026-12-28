import { env } from '../config/env.js';

/**
 * Outbound email abstraction. No SMTP provider is bundled: in development the
 * message is written to the server console so the flow can be tested end to
 * end; in production the call fails loudly until a transport is wired in,
 * so reset links are never silently dropped.
 */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export async function sendMail(message: MailMessage): Promise<void> {
  if (env.NODE_ENV === 'production') {
    throw new Error('No email transport configured. Wire an SMTP/provider transport in utils/mailer.ts.');
  }
  // Development only: print to the console. Never logs in production.
  console.info(`\n[mailer:dev] To: ${message.to}\n[mailer:dev] Subject: ${message.subject}\n${message.text}\n`);
}
