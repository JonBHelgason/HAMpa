import {
  Contrast,
  Crosshair,
  Filter,
  Flame,
  Gavel,
  HeartPulse,
  Infinity as InfinityIcon,
  Maximize2,
  MessageCircleQuestion,
  Scale,
  Sparkles,
  Tag,
  Telescope,
  TrendingDown,
  type LucideIcon,
} from 'lucide-react';
import {
  getDistortionById,
  type DistortionIconName,
} from '../../data/distortions';

const ICON_MAP: Record<DistortionIconName, LucideIcon> = {
  contrast: Contrast,
  scale: Scale,
  infinity: InfinityIcon,
  filter: Filter,
  'heart-pulse': HeartPulse,
  'trending-down': TrendingDown,
  'message-question': MessageCircleQuestion,
  telescope: Telescope,
  gavel: Gavel,
  tag: Tag,
  flame: Flame,
  crosshair: Crosshair,
  maximize: Maximize2,
};

export interface DistortionIconProps {
  distortionId: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', { box: string; icon: string }> = {
  xs: { box: 'h-4 w-4 rounded-full', icon: 'h-2.5 w-2.5' },
  sm: { box: 'h-6 w-6 rounded-lg', icon: 'h-3.5 w-3.5' },
  md: { box: 'h-7 w-7 rounded-xl', icon: 'h-4 w-4' },
};

export function DistortionIcon({
  distortionId,
  size = 'md',
  className = '',
}: DistortionIconProps) {
  const def = getDistortionById(distortionId);
  const Icon = def ? ICON_MAP[def.icon] : Sparkles;
  const color = def?.color ?? '#6e655b';
  const sizing = SIZE_CLASSES[size];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center ${sizing.box} ${className}`}
      style={{
        color,
        backgroundColor: `${color}1f`,
      }}
    >
      <Icon className={sizing.icon} strokeWidth={2.1} />
    </span>
  );
}
