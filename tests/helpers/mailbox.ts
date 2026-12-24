/**
 * Stands in for Resend. A test file uses it like this, before its imports run:
 *
 *   vi.hoisted(() => (process.env.RESEND_API_KEY = "re_test"));
 *   vi.mock("resend", async () => (await import("../helpers/mailbox")).resendModule);
 */
export interface Mail {
  from: string;
  to: string;
  cc?: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
}
export const mailbox = {
  sent: [] as Mail[],
  /** The next emails are refused, as when Resend is down. */
  down: false,
  reset() {
    this.sent = [];
    this.down = false;
  },
  last() {
    return this.sent.at(-1)!;
  },
};
export const resendModule = {
  Resend: class {
    emails = {
      send: async (m: Mail) => {
        if (mailbox.down) return { data: null, error: { message: "down" } };
        mailbox.sent.push(m);
        return { data: { id: `mail_${mailbox.sent.length}` }, error: null };
      },
    };
  },
};
