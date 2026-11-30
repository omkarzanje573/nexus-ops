import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export async function sendEmail({ to, subject, html, text }) {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) {
    if (env.NODE_ENV === 'development') return false;
    throw new AppError('Email delivery is not configured. Set EMAIL_API_KEY and EMAIL_FROM.', 503, 'EMAIL_NOT_CONFIGURED');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.EMAIL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, html, text }),
  });
  if (!response.ok) throw new AppError('Email provider could not send the message', 502, 'EMAIL_DELIVERY_FAILED');
  return true;
}
