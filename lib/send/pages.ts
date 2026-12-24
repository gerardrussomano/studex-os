import { FileText, type LucideIcon, Mail, ReceiptText, Video } from "lucide-react";

/** What can be sent to a customer, and where. Each page takes ?customer=. */
export const SEND_PAGES: {
  key: "email" | "call" | "invoice" | "quote";
  href: string;
  icon: LucideIcon;
}[] = [
  { key: "email", href: "/send/email", icon: Mail },
  { key: "call", href: "/send/call", icon: Video },
  { key: "invoice", href: "/invoices/new", icon: FileText },
  { key: "quote", href: "/invoices/quotes/new", icon: ReceiptText },
];
