/**
 * Carnet's icons, by what they mean. The shapes are Papicons glyphs
 * (src/components/papicons.ts) drawn by the shared Icon component.
 */
import { Icon as Base, type Glyph, type IconSize } from "@/components/icon";
import {
  Add,
  AlertTriangle,
  Archive,
  ArrowDownBox,
  ArrowLeft,
  ArrowRight,
  ArrowUpBox,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ColorTheme,
  Cross,
  Dots,
  ExternalLink,
  Folder,
  Gears,
  Grid,
  Link,
  List,
  Lock,
  Mail,
  MapPin,
  Menu,
  Moon,
  Newspaper,
  Paper,
  PenAlt,
  Search,
  Sparkles,
  Sun,
  Sunrise,
  Tasks,
  Trash,
  User,
} from "@/components/papicons";

// Papicons has no undo or redo arrow: these two are drawn as strokes of the
// same weight as its shapes.
const Undo: Glyph = [
  { d: "M9 14 4 9l5-5", stroke: true },
  { d: "M4 9h10.5a5.5 5.5 0 0 1 0 11H11", stroke: true },
];
const Redo: Glyph = [
  { d: "m15 14 5-5-5-5", stroke: true },
  { d: "M20 9H9.5a5.5 5.5 0 0 0 0 11H13", stroke: true },
];

const glyphs = {
  // Navigation
  logo: Bookmark,
  today: Sunrise,
  applications: List,
  activities: Calendar,
  documents: Paper,
  profile: User,
  report: Newspaper,
  settings: Gears,
  // Actions
  plus: Add,
  pen: PenAlt,
  trash: Trash,
  copy: Paper,
  send: Mail,
  download: ArrowDownBox,
  upload: ArrowUpBox,
  publish: ArrowUpBox,
  undo: Undo,
  redo: Redo,
  restore: Undo,
  sparkles: Sparkles,
  search: Search,
  archive: Archive,
  external: ExternalLink,
  link: Link,
  more: Dots,
  grip: Menu,
  x: Cross,
  // Directions
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  chevronDown: ChevronDown,
  chevronRight: ChevronRight,
  // Things and states
  calendar: Calendar,
  pin: MapPin,
  folder: Folder,
  sheet: Grid,
  lock: Lock,
  check: Check,
  done: Tasks,
  warning: AlertTriangle,
  // Theme
  sun: Sun,
  moon: Moon,
  system: ColorTheme,
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof glyphs;

export function Icon({
  name,
  size,
  label,
  className,
}: {
  name: IconName;
  size?: IconSize;
  label?: string;
  className?: string;
}) {
  return (
    <Base
      glyph={glyphs[name]}
      size={size}
      label={label}
      className={className}
    />
  );
}
