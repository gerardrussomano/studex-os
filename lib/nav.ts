import {
  CalendarDays,
  Clock,
  FileText,
  Folder,
  FolderKanban,
  House,
  type LucideIcon,
  Receipt,
  Settings,
  SquareCheckBig,
  Users,
} from "lucide-react";

export interface NavItem {
  href: string;
  key:
    | "dashboard"
    | "contacts"
    | "projects"
    | "tasks"
    | "calendar"
    | "time"
    | "book"
    | "invoices"
    | "documents"
    | "settings";
  icon: LucideIcon;
  /** Phase in which the module is built (placeholder page until then). */
  phase: number;
}

export const NAV: NavItem[] = [
  { href: "/", key: "dashboard", icon: House, phase: 1 },
  { href: "/contacts", key: "contacts", icon: Users, phase: 2 },
  { href: "/projects", key: "projects", icon: FolderKanban, phase: 2 },
  { href: "/tasks", key: "tasks", icon: SquareCheckBig, phase: 2 },
  { href: "/calendar", key: "calendar", icon: CalendarDays, phase: 2 },
  { href: "/time", key: "time", icon: Clock, phase: 3 },
  { href: "/book", key: "book", icon: Receipt, phase: 4 },
  { href: "/invoices", key: "invoices", icon: FileText, phase: 5 },
  { href: "/documents", key: "documents", icon: Folder, phase: 5 },
  { href: "/settings", key: "settings", icon: Settings, phase: 1 },
];

/** Bottom bar on phones: the four things done on the go, plus "Más". */
export const MOBILE_PRIMARY: NavItem["key"][] = ["dashboard", "tasks", "time", "book"];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
