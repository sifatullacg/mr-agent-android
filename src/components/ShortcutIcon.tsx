import {
  Activity,
  BookOpen,
  Cpu,
  FileText,
  HardDrive,
  Lock,
  Network,
  Radar,
  RefreshCw,
  Search,
  Shield,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import { ShortcutIconName } from '../types/dispatch';

interface ShortcutIconProps {
  name: ShortcutIconName;
  className?: string;
}

export function ShortcutIcon({ name, className = 'w-3.5 h-3.5' }: ShortcutIconProps) {
  switch (name) {
    case ShortcutIconName.ACTIVITY:
      return <Activity className={className} aria-hidden="true" />;
    case ShortcutIconName.SHIELD:
      return <Shield className={className} aria-hidden="true" />;
    case ShortcutIconName.FILE_TEXT:
      return <FileText className={className} aria-hidden="true" />;
    case ShortcutIconName.NETWORK:
      return <Network className={className} aria-hidden="true" />;
    case ShortcutIconName.RADAR:
      return <Radar className={className} aria-hidden="true" />;
    case ShortcutIconName.SEARCH:
      return <Search className={className} aria-hidden="true" />;
    case ShortcutIconName.LOCK:
      return <Lock className={className} aria-hidden="true" />;
    case ShortcutIconName.CPU:
      return <Cpu className={className} aria-hidden="true" />;
    case ShortcutIconName.HARD_DRIVE:
      return <HardDrive className={className} aria-hidden="true" />;
    case ShortcutIconName.TERMINAL:
      return <Terminal className={className} aria-hidden="true" />;
    case ShortcutIconName.REFRESH:
      return <RefreshCw className={className} aria-hidden="true" />;
    case ShortcutIconName.ZAP:
      return <Zap className={className} aria-hidden="true" />;
    case ShortcutIconName.WRENCH:
      return <Wrench className={className} aria-hidden="true" />;
    case ShortcutIconName.BOOK_OPEN:
      return <BookOpen className={className} aria-hidden="true" />;
    default:
      return <Terminal className={className} aria-hidden="true" />;
  }
}
