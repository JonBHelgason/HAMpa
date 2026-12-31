import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  Moon,
  Snowflake,
  Sun,
  Wind,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { WeatherCondition, WeatherSnapshot } from '../../db/schema';
import {
  formatWeatherSummary,
  formatWeatherTemp,
  getWeatherLabel,
} from '../../domain/weather';

interface WeatherVisual {
  Icon: LucideIcon;
  colorVar: string;
}

function getWeatherVisual(
  condition: WeatherCondition,
  isDay = true,
): WeatherVisual {
  switch (condition) {
    case 'clear':
      return isDay
        ? { Icon: Sun, colorVar: 'var(--weather-sun)' }
        : { Icon: Moon, colorVar: 'var(--weather-night)' };
    case 'partly_cloudy':
      return isDay
        ? { Icon: CloudSun, colorVar: 'var(--weather-sun)' }
        : { Icon: CloudMoon, colorVar: 'var(--weather-night)' };
    case 'cloudy':
      return { Icon: Cloud, colorVar: 'var(--weather-cloud)' };
    case 'fog':
      return { Icon: CloudFog, colorVar: 'var(--weather-cloud)' };
    case 'drizzle':
      return { Icon: CloudDrizzle, colorVar: 'var(--weather-rain)' };
    case 'rain':
      return { Icon: CloudRain, colorVar: 'var(--weather-rain)' };
    case 'sleet':
      return { Icon: CloudHail, colorVar: 'var(--weather-snow)' };
    case 'snow':
      return { Icon: Snowflake, colorVar: 'var(--weather-snow)' };
    case 'storm':
      return { Icon: CloudLightning, colorVar: 'var(--weather-storm)' };
    case 'windy':
      return { Icon: Wind, colorVar: 'var(--weather-wind)' };
  }
}

export interface WeatherBadgeProps {
  weather: WeatherSnapshot;
  variant?: 'inline' | 'pill' | 'detailed';
  onRemove?: () => void;
  className?: string;
}

export function WeatherBadge({
  weather,
  variant = 'inline',
  onRemove,
  className = '',
}: WeatherBadgeProps) {
  const { Icon, colorVar } = getWeatherVisual(
    weather.condition,
    weather.isDay ?? true,
  );
  const summary = formatWeatherSummary(weather);
  const temp = formatWeatherTemp(weather.tempC);
  const label = getWeatherLabel(weather.condition);

  if (variant === 'inline') {
    return (
      <span
        title={summary}
        aria-label={`Veður: ${summary}`}
        className={`inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] ${className}`}
      >
        <Icon
          className="h-3.5 w-3.5 shrink-0"
          strokeWidth={1.75}
          style={{ color: colorVar }}
          aria-hidden="true"
        />
        <span className="tabular-nums">{temp}</span>
      </span>
    );
  }

  if (variant === 'detailed') {
    return (
      <span
        title={summary}
        aria-label={`Veður: ${summary}`}
        className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] ${className}`}
      >
        <Icon
          className="h-3.5 w-3.5 shrink-0"
          strokeWidth={1.75}
          style={{ color: colorVar }}
          aria-hidden="true"
        />
        <span className="tabular-nums text-[var(--text-primary)]">{temp}</span>
        <span>{label}</span>
        {typeof weather.windMs === 'number' && weather.windMs >= 6 && (
          <span className="tabular-nums opacity-80">· {weather.windMs} m/s</span>
        )}
      </span>
    );
  }

  // 'pill' variant (used in sheets and headers)
  return (
    <span
      title={summary}
      aria-label={`Veður: ${summary}`}
      className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] ${className}`}
    >
      <Icon
        className="h-3.5 w-3.5 shrink-0"
        strokeWidth={1.75}
        style={{ color: colorVar }}
        aria-hidden="true"
      />
      <span className="tabular-nums text-[var(--text-primary)]">{temp}</span>
      <span className="hidden sm:inline">{label}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Fjarlægja veður úr skráningu"
          className="-mr-1 inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-page)] hover:text-[var(--text-primary)]"
        >
          <X className="h-2.5 w-2.5" strokeWidth={2.2} />
        </button>
      )}
    </span>
  );
}
