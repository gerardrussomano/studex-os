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
}

export const NAV: NavItem[] = [
  { href: "/", key: "dashboard", icon: House },
  { href: "/contacts", key: "contacts", icon: Users },
  { href: "/projects", key: "projects", icon: FolderKanban },
  { href: "/tasks", key: "tasks", icon: SquareCheckBig },
  { href: "/calendar", key: "calendar", icon: CalendarDays },
  { href: "/time", key: "time", icon: Clock },
  { href: "/book", key: "book", icon: Receipt },
  { href: "/invoices", key: "invoices", icon: FileText },
  { href: "/documents", key: "documents", icon: Folder },
  { href: "/settings", key: "settings", icon: Settings },
];

/** Bottom bar on phones: the four things done on the go, plus "Más". */
export const MOBILE_PRIMARY: NavItem["key"][] = ["dashboard", "tasks", "time", "book"];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
