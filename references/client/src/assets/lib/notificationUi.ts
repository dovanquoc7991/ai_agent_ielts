import {
  BookOpen,
  Bell,
  FileStack,
  GraduationCap,
  Headphones,
  Megaphone,
  Mic,
  Pencil,
  type LucideIcon,
} from "lucide-react";

export type NotificationTone =
  | "reading"
  | "listening"
  | "writing"
  | "speaking"
  | "post"
  | "classroom"
  | "default";

export type NotificationMeta = {
  icon: LucideIcon;
  tone: NotificationTone;
  /** Short label shown as a chip, e.g. "Reading" or "Full test". */
  label: string;
};

const SKILLS: Record<string, { icon: LucideIcon; tone: NotificationTone; label: string }> = {
  reading: { icon: BookOpen, tone: "reading", label: "Reading" },
  listening: { icon: Headphones, tone: "listening", label: "Listening" },
  writing: { icon: Pencil, tone: "writing", label: "Writing" },
  speaking: { icon: Mic, tone: "speaking", label: "Speaking" },
};

/** Maps a server notification type (e.g. `reading.section.created`) to an icon, colour tone and label. */
export function getNotificationMeta(type: string): NotificationMeta {
  const [group = "", kind = ""] = (type || "").split(".");

  if (group === "post") return { icon: Megaphone, tone: "post", label: "Announcement" };
  if (group === "classroom") return { icon: GraduationCap, tone: "classroom", label: "Classroom" };

  const skill = SKILLS[group];
  if (skill) {
    return kind === "full_test"
      ? { icon: FileStack, tone: skill.tone, label: `Full ${skill.label}` }
      : skill;
  }

  return { icon: Bell, tone: "default", label: "Update" };
}

const RTF = typeof Intl !== "undefined" && "RelativeTimeFormat" in Intl
  ? new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" })
  : null;

/** "5 min. ago", "yesterday", "3 days ago"; falls back to a date for anything older than a week. */
export function formatRelativeTime(value: string, now: number = Date.now()): string {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "";

  const diffSeconds = Math.round((time - now) / 1000);
  const abs = Math.abs(diffSeconds);

  if (abs < 45) return "Just now";
  if (!RTF) return new Date(time).toLocaleDateString();

  if (abs < 3600) return RTF.format(Math.round(diffSeconds / 60), "minute");
  if (abs < 86400) return RTF.format(Math.round(diffSeconds / 3600), "hour");
  if (abs < 7 * 86400) return RTF.format(Math.round(diffSeconds / 86400), "day");

  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export type NotificationGroupKey = "new" | "earlier";

/** Splits notifications into unread ("new") and already-read ("earlier") sections, keeping order. */
export function groupNotifications<T extends { read_at?: string | null }>(items: T[]) {
  const groups: Array<{ key: NotificationGroupKey; label: string; items: T[] }> = [
    { key: "new", label: "New", items: items.filter((item) => !item.read_at) },
    { key: "earlier", label: "Earlier", items: items.filter((item) => !!item.read_at) },
  ];
  return groups.filter((group) => group.items.length > 0);
}
