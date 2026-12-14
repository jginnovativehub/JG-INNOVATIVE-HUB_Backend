import { sendBrevoEmail } from '../services/brevoEmail.service.js';
import { emailService } from '../services/email.service.js';

const getSenderDetails = () => {
  const rawFrom = process.env.BREVO_SENDER_EMAIL || process.env.SMTP_USER || process.env.SMTP_FROM;
  if (!rawFrom) return null;

  const match = rawFrom.match(/^(.*)<(.+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, '');
    const email = match[2].trim();
    return { rawFrom, email, name: name || undefined };
  }

  return {
    rawFrom: rawFrom.trim(),
    email: rawFrom.trim(),
    name: process.env.BREVO_SENDER_NAME?.trim() || undefined,
  };
};

const formatReplyTo = (replyTo) => {
  if (!replyTo?.email) return undefined;
  return replyTo.name ? `"${replyTo.name}" <${replyTo.email}>` : replyTo.email;
};

export const getFrontendBaseUrl = () => {
  const u = process.env.FRONTEND_URL?.trim();
  if (u) return u.replace(/\/$/, '');
  const login = process.env.LOGIN_URL?.trim();
  if (login) return login.replace(/\/login\/?$/, '').replace(/\/$/, '');
  if (process.env.NODE_ENV === 'production' && process.env.DOMAIN?.trim()) {
    const d = process.env.DOMAIN.trim().replace(/^https?:\/\//, '');
    return `https://${d}`;
  }
  return 'http://localhost:5177';
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const BASE_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const renderEmailLayout = ({
  title,
  heading = '',
  bodyHtml,
  cta,
  footerNote = 'This is an automated email. Please do not reply to this message.',
}) => {
  const ctaBlock = cta?.url
    ? `<p style="margin: 22px 0 6px 0;">
         <a href="${escapeHtml(cta.url)}" target="_blank" style="display: inline-block; background-color: #1184d4; color: #ffffff; padding: 10px 20px; font-family: ${BASE_FONT}; font-size: 14px; font-weight: 600; text-decoration: none; border-radius: 6px;">
           ${escapeHtml(cta.label)}
         </a>
       </p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: ${BASE_FONT}; color: #374151;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f8fafc; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 560px; background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px;">
          <tr>
            <td style="padding: 20px 28px 16px 28px; border-bottom: 1px solid #e5e7eb;">
              <span style="font-family: ${BASE_FONT}; font-size: 15px; font-weight: 700; color: #111827;">Innovative Hub</span>
            </td>
          </tr>
          <tr>
            <td style="padding: 24px 28px; font-family: ${BASE_FONT}; font-size: 14px; line-height: 1.65; color: #374151;">
              ${heading ? `<h1 style="margin: 0 0 16px 0; font-family: ${BASE_FONT}; font-size: 19px; line-height: 1.35; font-weight: 600; color: #111827;">${heading}</h1>` : ''}
              ${bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 28px 20px 28px; border-top: 1px solid #e5e7eb; font-family: ${BASE_FONT}; font-size: 12px; line-height: 1.6; color: #6b7280;">
              <p style="margin: 0 0 4px 0;">Team Innovative Hub &middot; <a href="https://www.inovative-hub.com" target="_blank" style="color: #1184d4; text-decoration: none;">www.inovative-hub.com</a></p>
              ${footerNote ? `<p style="margin: 0; color: #9ca3af;">${escapeHtml(footerNote)}</p>` : ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

const sendEmailWithFallback = async ({ toEmail, toName, subject, html, attachments = [], replyTo }) => {
  const sender = getSenderDetails();
  let brevoFailed = false;

  if (!sender) {
    console.warn('Mail: sender not configured; skipping Brevo');
    brevoFailed = true;
  } else if (!process.env.BREVO_API_KEY) {
    console.warn('Mail: Brevo API key not configured; skipping Brevo');
    brevoFailed = true;
  }

  if (!brevoFailed) {
    try {
      await sendBrevoEmail({
        sender: { email: sender.email, name: sender.name },
        to: { email: toEmail, name: toName },
        subject,
        html,
        replyTo: replyTo ? { email: replyTo.email, name: replyTo.name } : undefined,
      });
      console.log(`[Brevo] Email successfully sent to ${toEmail}`);
      return true;
    } catch (err) {
      console.error(`[Brevo] Failed for ${toEmail}: ${err?.message}`);
      brevoFailed = true;
    }
  }

  if (brevoFailed) {
    console.log(`[Fallback] Attempting to send email using NodeMailer (Gmail SMTP) to ${toEmail}`);
    try {
      await emailService.sendOperationalEmail(toEmail, subject, html, attachments, replyTo);
      console.log(`[Fallback] Email successfully sent via SMTP to ${toEmail}`);
      return true;
    } catch (err) {
      console.error(`[Fallback] SMTP Failed for ${toEmail}: ${err?.message}`);
      return false;
    }
  }
};

const buildOrderUrl = (orderId, baseUrl) => `${(baseUrl || getFrontendBaseUrl()).replace(/\/$/, '')}/order/${orderId}`;

const renderOrderMeta = (orderId, totalAmount) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 14px 0; border-top: 1px solid #e5e7eb; border-bottom: 1px solid #e5e7eb;">
    <tr>
      <td style="padding: 10px 0; font-size: 13px; color: #6b7280;">Order ID</td>
      <td align="right" style="padding: 10px 0; font-size: 13px; font-weight: 600; color: #111827;">${escapeHtml(orderId)}</td>
    </tr>
    <tr>
      <td style="padding: 10px 0; border-top: 1px solid #f3f4f6; font-size: 13px; color: #6b7280;">Total</td>
      <td align="right" style="padding: 10px 0; border-top: 1px solid #f3f4f6; font-size: 13px; font-weight: 600; color: #111827;">&#8377;${Number(totalAmount || 0).toFixed(2)}</td>
    </tr>
  </table>
`;

export const sendOrderConfirmedEmail = async ({ email, name, order }) => {
  const orderId = order?._id != null ? String(order._id) : '';
  const subject = `Order Confirmed - ${orderId} | Innovative Hub`;
  const orderUrl = buildOrderUrl(orderId, getFrontendBaseUrl());
  const html = renderEmailLayout({
    title: subject,
    heading: 'Order Confirmed',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hi ${escapeHtml(name || 'Customer')},</p>
      <p style="margin: 0 0 12px 0;">Your order has been confirmed and is being prepared.</p>
      ${renderOrderMeta(orderId, order?.totalAmount)}
      <p style="margin: 0;">We will notify you when your order is packed and shipped.</p>
    `,
    cta: { label: 'View Order Details', url: orderUrl },
  });
  await sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};

export const sendOrderPackedEmail = async ({ email, name, order }) => {
  const orderId = order?._id != null ? String(order._id) : '';
  const subject = `Order Packed - ${orderId} | Innovative Hub`;
  const orderUrl = buildOrderUrl(orderId, getFrontendBaseUrl());
  const html = renderEmailLayout({
    title: subject,
    heading: 'Order Packed',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hi ${escapeHtml(name || 'Customer')},</p>
      <p style="margin: 0 0 12px 0;">Your order has been packed and is ready to ship.</p>
      ${renderOrderMeta(orderId, order?.totalAmount)}
      <p style="margin: 0;">We will send another email with tracking details once it ships.</p>
    `,
    cta: { label: 'View Order', url: orderUrl },
  });
  await sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};

export const sendOrderShippedEmail = async ({ email, name, order, trackingLink, trackingMessage }) => {
  const orderId = order?._id != null ? String(order._id) : '';
  const subject = `Order Shipped - ${orderId} | Innovative Hub`;
  const orderUrl = buildOrderUrl(orderId, getFrontendBaseUrl());
  const trackingHtml = (trackingLink || trackingMessage)
    ? `<p style="margin: 12px 0 0 0;"><strong>Tracking:</strong> ${
        trackingLink ? `<a href="${escapeHtml(trackingLink)}" style="color: #1184d4; text-decoration: none;">Track your shipment</a>` : ''
      }${trackingMessage ? ` &ndash; ${escapeHtml(trackingMessage)}` : ''}</p>`
    : '<p style="margin: 12px 0 0 0;">You will receive tracking details soon.</p>';

  const html = renderEmailLayout({
    title: subject,
    heading: 'Order Shipped',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hi ${escapeHtml(name || 'Customer')},</p>
      <p style="margin: 0 0 12px 0;">Your order has been shipped.</p>
      ${renderOrderMeta(orderId, order?.totalAmount)}
      ${trackingHtml}
    `,
    cta: { label: 'View Order', url: orderUrl },
  });
  await sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};

export const sendOrderDeliveredEmail = async ({ email, name, order }) => {
  const orderId = order?._id != null ? String(order._id) : '';
  const subject = `Order Delivered - ${orderId} | Innovative Hub`;
  const orderPageUrl = buildOrderUrl(orderId, getFrontendBaseUrl());
  const html = renderEmailLayout({
    title: subject,
    heading: 'Order Delivered',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hi ${escapeHtml(name || 'Customer')},</p>
      <p style="margin: 0 0 12px 0;">Your order has been successfully delivered. Thank you for shopping with Innovative Hub.</p>
      ${renderOrderMeta(orderId, order?.totalAmount)}
    `,
    cta: { label: 'View Order', url: orderPageUrl },
  });

  return sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};

export const sendOrderFailedEmail = async ({ email, name, reason }) => {
  const subject = 'Payment Failed - Innovative Hub';
  const checkoutUrl = `${getFrontendBaseUrl()}/checkout`;
  const html = renderEmailLayout({
    title: subject,
    heading: 'Payment Failed',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hi ${escapeHtml(name || 'Customer')},</p>
      <p style="margin: 0 0 12px 0;">Your payment could not be completed. No order was placed and your cart items are still saved.</p>
      ${reason ? `<p style="margin: 0 0 12px 0; color: #991b1b;"><strong>Reason:</strong> ${escapeHtml(reason)}</p>` : ''}
      <p style="margin: 0;">You can retry from checkout or use a different payment method.</p>
    `,
    cta: { label: 'Go to Checkout', url: checkoutUrl },
  });

  return sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};

/** Sends reset link only. Never includes old/new password or token as plain text. */
export const sendPasswordResetEmail = async ({ email, name, resetUrl }) => {
  const subject = 'Reset your Innovative Hub password';
  const html = renderEmailLayout({
    title: subject,
    heading: 'Reset your password',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hi ${escapeHtml(name || 'Customer')},</p>
      <p style="margin: 0 0 12px 0;">We received a request to reset your password. Use the button below to choose a new password.</p>
      <p style="margin: 0; font-size: 13px; color: #6b7280;">This link expires in 1 hour. If you did not request this, you can safely ignore this email.</p>
    `,
    cta: { label: 'Reset Password', url: resetUrl },
  });

  return sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};

/** Sends email verification link with a button. Account is active only after user clicks. */
export const sendVerificationEmail = async ({ email, name, verifyUrl }) => {
  const subject = 'Verify your Innovative Hub account';
  const html = renderEmailLayout({
    title: subject,
    heading: 'Verify your email address',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hi ${escapeHtml(name || 'Customer')},</p>
      <p style="margin: 0 0 12px 0;">Thanks for signing up. Please verify your email address to activate your account.</p>
      <p style="margin: 0; font-size: 13px; color: #6b7280;">This link expires in 24 hours. If you did not create an account, you can ignore this email.</p>
    `,
    cta: { label: 'Verify Email', url: verifyUrl },
  });

  return sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};

export const sendContactEmail = async ({ toEmail, fromName, fromEmail, subject, message, attachments, attachmentList }) => {
  const formattedMessage = escapeHtml(message || '').replace(/\r?\n/g, '<br />');
  const html = renderEmailLayout({
    title: subject ? `Contact: ${subject}` : 'New Contact Message',
    heading: 'New Contact Message',
    bodyHtml: `
      <p style="margin: 0 0 6px 0;"><strong>Name:</strong> ${escapeHtml(fromName || 'N/A')}</p>
      <p style="margin: 0 0 6px 0;"><strong>Email:</strong> ${escapeHtml(fromEmail || 'N/A')}</p>
      ${subject ? `<p style="margin: 0 0 14px 0;"><strong>Subject:</strong> ${escapeHtml(subject)}</p>` : ''}
      <div style="padding: 12px 14px; background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; color: #374151;">
        ${formattedMessage}
      </div>
      ${attachmentList?.length ? `<p style="margin: 12px 0 0 0; font-size: 13px; color: #6b7280;"><strong>Attachments:</strong> ${escapeHtml(attachmentList.join(', '))}</p>` : ''}
    `,
    footerNote: 'Reply directly to this email to respond to the sender.',
  });

  const sent = await sendEmailWithFallback({
    toEmail,
    toName: 'Innovative Hub',
    subject: subject ? `Contact: ${subject}` : 'New Contact Message',
    html,
    attachments: attachments || [],
    replyTo: fromEmail ? { email: fromEmail, name: fromName } : undefined,
  });
  return sent;
};

export const sendWelcomeEmail = async ({ email, name }) => {
  const subject = 'Welcome to Innovative Hub';
  const baseUrl = getFrontendBaseUrl();
  const safeName = escapeHtml(name || 'User');

  const html = renderEmailLayout({
    title: subject,
    heading: 'Welcome to Innovative Hub',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hello ${safeName},</p>
      <p style="margin: 0 0 12px 0;">Your account has been successfully created.</p>
      <p style="margin: 0 0 16px 0;">
        You're now part of an ecosystem built for people who don't just learn technology &mdash; they build with it.
      </p>
      <p style="margin: 0 0 8px 0; font-weight: 600; color: #111827;">At Innovative Hub, you can explore:</p>
      <ul style="margin: 0 0 16px 0; padding-left: 18px; color: #374151;">
        <li style="margin-bottom: 6px;"><strong>Components &amp; Electronics</strong> &mdash; Find the tools and components you need for your next project.</li>
        <li style="margin-bottom: 6px;"><strong>Projects &amp; Project Kits</strong> &mdash; Turn ideas into working prototypes through practical projects.</li>
        <li style="margin-bottom: 6px;"><strong>Learning &amp; Workshops</strong> &mdash; Learn robotics, electronics, embedded systems, IoT and emerging technologies.</li>
        <li style="margin-bottom: 0;"><strong>Innovation &amp; Product Development</strong> &mdash; Explore ideas, develop prototypes and work towards real-world solutions.</li>
      </ul>
      <p style="margin: 0 0 12px 0;">Your account is your starting point. What you build from here is up to you.</p>
      <p style="margin: 0 0 12px 0; font-weight: 600; color: #111827;">Think. Build. Innovate.</p>
      <p style="margin: 0 0 14px 0;">We look forward to seeing what you create.</p>
      <p style="margin: 0;">Regards,<br /><strong>Team Innovative Hub</strong><br /><span style="color: #6b7280;">Where Ideas Become Innovation.</span></p>
    `,
    cta: { label: 'Explore Innovative Hub', url: baseUrl },
  });

  await sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};

export const sendOrderSuccessEmail = async ({ email, name, order }) => {
  return sendOrderConfirmedEmail({ email, name, order });
};

export const sendInternshipApplicationEmail = async ({ email, name, category }) => {
  const subject = 'Internship Application Received - Innovative Hub';
  const categoryName = category === 'paid' ? 'Paid Internship' : 'Self-Funded Internship';
  const html = renderEmailLayout({
    title: subject,
    heading: 'Internship Application Received',
    bodyHtml: `
      <p style="margin: 0 0 12px 0;">Hello ${escapeHtml(name || 'Applicant')},</p>
      <p style="margin: 0 0 12px 0;">Your application for the <strong>${escapeHtml(categoryName)}</strong> program at Innovative Hub has been received.</p>
      <p style="margin: 0;">Our team will review your application and get back to you shortly.</p>
    `,
  });
  await sendEmailWithFallback({ toEmail: email, toName: name, subject, html });
};
