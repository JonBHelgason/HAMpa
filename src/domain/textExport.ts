import { LEVEL_LABELS } from '../data/defaults';
import { getDistortionById } from '../data/distortions';
import {
  normalizeIntensityTo10,
  resolveEmotionDisplay,
} from '../data/emotionWheel';
import { GUIDING_PROMPTS } from '../data/prompts';
import type {
  DiaryEntry,
  GarminDayRecord,
  QuickMoodEntry,
  ThoughtRecord,
  WeightEntry,
} from '../db/schema';
import { formatIcelandicDate, formatTimeOfDay } from './dates';
import { formatWeatherSummary } from './weather';

export interface TextExportInput {
  fromDateKey: string;
  toDateKey: string;
  thoughtRecords: ThoughtRecord[];
  quickMoods: QuickMoodEntry[];
  diaryEntries: DiaryEntry[];
  includeHealthSummary?: boolean;
  garmin?: Record<string, GarminDayRecord>;
  weights?: WeightEntry[];
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function buildTextExport(input: TextExportInput): string {
  const { fromDateKey, toDateKey } = input;
  const inRange = (dk: string) => dk >= fromDateKey && dk <= toDateKey;

  const thoughts = input.thoughtRecords
    .filter((r) => inRange(r.dateKey))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const moods = input.quickMoods
    .filter((m) => inRange(m.dateKey))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const diary = input.diaryEntries
    .filter((d) => inRange(d.dateKey))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const lines: string[] = [];
  lines.push(`HAMpa — Yfirlit fyrir tímabilið ${fromDateKey} til ${toDateKey}`);
  lines.push('='.repeat(54));
  lines.push('');

  if (input.includeHealthSummary && input.garmin) {
    const gDays = Object.entries(input.garmin)
      .filter(([dk]) => inRange(dk))
      .map(([, v]) => v);
    const sleeps = gDays
      .map((d) => d.sleep_hrs)
      .filter((v): v is number => typeof v === 'number');
    const steps = gDays
      .map((d) => d.steps)
      .filter((v): v is number => typeof v === 'number');
    const hrvs = gDays
      .map((d) => d.hrv_ms)
      .filter((v): v is number => typeof v === 'number');
    const scores = gDays
      .map((d) => d.sleep_score)
      .filter((v): v is number => typeof v === 'number');

    const wEntries = (input.weights ?? [])
      .filter((w) => inRange(w.dateKey))
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    lines.push('HEILSUYFIRLIT (Garmin & þyngd)');
    lines.push('-'.repeat(30));
    const avgSleep = avg(sleeps);
    const avgScore = avg(scores);
    const avgSteps = avg(steps);
    const avgHrv = avg(hrvs);
    if (avgSleep !== null) {
      lines.push(
        `Meðalsvefn: ${avgSleep.toFixed(1)} klst. (${sleeps.length} nætur)${
          avgScore !== null ? ` · Svefnstig: ${Math.round(avgScore)}` : ''
        }`,
      );
    }
    if (avgSteps !== null) {
      lines.push(`Meðalskref: ${Math.round(avgSteps).toLocaleString('is-IS')} / dag`);
    }
    if (avgHrv !== null) {
      lines.push(`Meðal-HRV: ${Math.round(avgHrv)} ms`);
    }
    if (wEntries.length > 0) {
      const first = wEntries[0];
      const last = wEntries[wEntries.length - 1];
      const diff = Math.round((last.kg - first.kg) * 10) / 10;
      lines.push(
        `Þyngd: ${first.kg} kg (${first.dateKey}) → ${last.kg} kg (${last.dateKey}) [${
          diff >= 0 ? `+${diff}` : diff
        } kg]`,
      );
    }
    if (gDays.length === 0 && wEntries.length === 0) {
      lines.push('Engin Garmin- eða þyngdargögn á þessu tímabili.');
    }
    lines.push('');
  }

  lines.push(`SAMANTEKT: ${thoughts.length} hugsanaskráningar · ${moods.length} líðanskráningar · ${diary.length} dagbókardagar`);
  lines.push('');

  if (thoughts.length > 0) {
    lines.push('HUGSANASKRÁNINGAR');
    lines.push('-'.repeat(30));
    for (const rec of thoughts) {
      const statusLabel =
        rec.status === 'completed'
          ? 'Lokið'
          : rec.status === 'incomplete'
            ? 'Ókláruð'
            : 'Drög';
      lines.push(
        `\n[${formatIcelandicDate(rec.dateKey)} kl. ${formatTimeOfDay(rec.createdAt)}] (${statusLabel})`,
      );
      if (rec.weather) {
        lines.push(`Veður: ${formatWeatherSummary(rec.weather)}`);
      }
      if (rec.situation.title?.trim()) {
        lines.push(`Titill: ${rec.situation.title.trim()}`);
      }
      if (
        rec.situation.description.trim() &&
        rec.situation.description.trim() !== rec.situation.title?.trim()
      ) {
        lines.push(`Aðstæður: ${rec.situation.description.trim()}`);
      }
      if (rec.situation.tags.length > 0) {
        lines.push(`Merki: ${rec.situation.tags.join(', ')}`);
      }
      if (rec.emotions.length > 0) {
        const emText = rec.emotions
          .map((em) => {
            const label = resolveEmotionDisplay(em.emotionId).label;
            const before = normalizeIntensityTo10(em.intensityBefore);
            if (typeof em.intensityAfter === 'number') {
              const after = normalizeIntensityTo10(em.intensityAfter);
              return `${label} (${before}/10 → ${after}/10)`;
            }
            return `${label} (${before}/10)`;
          })
          .join(', ');
        lines.push(`Tilfinningar: ${emText}`);
      }
      for (const group of rec.thoughtGroups) {
        const gThoughts = rec.thoughts
          .filter((t) => t.groupId === group.id && t.text.trim())
          .map((t) => `„${t.text.trim()}“`);
        if (gThoughts.length === 0) continue;
        const belief =
          typeof group.beliefAfter === 'number'
            ? `${group.beliefBefore}% → ${group.beliefAfter}%`
            : `${group.beliefBefore}%`;
        lines.push(`Hugsun: ${gThoughts.join(' / ')} (trú: ${belief})`);
        if (group.distortionIds.length > 0) {
          const names = group.distortionIds.map(
            (id) => getDistortionById(id)?.name ?? id,
          );
          lines.push(`  Hugsunarvillur: ${names.join(', ')}`);
        }
        const efaAns =
          group.promptAnswers.efa?.trim() || group.promptAnswers.rok?.trim();
        const ljosAns = group.promptAnswers.ljos?.trim();
        const balancedAns = group.balancedThought.trim();
        const efaPrompt = GUIDING_PROMPTS.find((p) => p.id === 'efa');
        const ljosPrompt = GUIDING_PROMPTS.find((p) => p.id === 'ljos');
        if (efaAns && efaPrompt) {
          lines.push(`  ${efaPrompt.question} ${efaAns}`);
        }
        if (ljosAns && ljosPrompt) {
          lines.push(`  ${ljosPrompt.question} ${ljosAns}`);
        }
        if (balancedAns && balancedAns !== ljosAns) {
          lines.push(`  Annað ljós / jafnvægari hugsun: ${balancedAns}`);
        }
      }
    }
    lines.push('');
  }

  if (moods.length > 0) {
    lines.push('LÍÐANSKRÁNINGAR');
    lines.push('-'.repeat(30));
    for (const m of moods) {
      const ems = m.emotions
        .map(
          (e) =>
            `${resolveEmotionDisplay(e.emotionId).label} (${normalizeIntensityTo10(e.intensity)}/10)`,
        )
        .join(', ');
      const weatherPart = m.weather
        ? ` [${formatWeatherSummary(m.weather)}]`
        : '';
      lines.push(
        `[${formatIcelandicDate(m.dateKey)} kl. ${formatTimeOfDay(m.createdAt)}]${weatherPart} ${ems}${
          m.note.trim() ? ` — ${m.note.trim()}` : ''
        }`,
      );
    }
    lines.push('');
  }

  if (diary.length > 0) {
    lines.push('DAGBÓK');
    lines.push('-'.repeat(30));
    for (const d of diary) {
      lines.push(
        `\n${formatIcelandicDate(d.dateKey)}${
          d.weather ? ` (${formatWeatherSummary(d.weather)})` : ''
        }`,
      );
      if (d.morning) {
        const parts: string[] = [];
        if (d.morning.energy) parts.push(`Orka: ${d.morning.energy}/5`);
        if (d.morning.mood) parts.push(`Líðan: ${d.morning.mood}/5`);
        if (parts.length > 0) lines.push(`  Morgunn: ${parts.join(' · ')}`);
        if (d.morning.gratitude?.trim()) {
          lines.push(`  Þakklæti: ${d.morning.gratitude.trim()}`);
        }
        const morningHabits = (d.morning.habits ?? []).filter(
          (h) => h.answer !== null,
        );
        if (morningHabits.length > 0) {
          lines.push(
            `  Morgunvenjur: ${morningHabits.map((h) => `${h.label}: ${h.answer ? 'Já' : 'Nei'}`).join(', ')}`,
          );
        }
      }
      if (d.evening) {
        const parts: string[] = [];
        if (d.evening.mood) parts.push(`Líðan: ${d.evening.mood}/5`);
        if (d.evening.interest) parts.push(`Áhugi/gleði: ${d.evening.interest}/5`);
        if (d.evening.eveningPhone)
          parts.push(`Kvöldsími: ${LEVEL_LABELS[d.evening.eveningPhone]}`);
        if (d.evening.eveningEating)
          parts.push(`Kvöldát: ${LEVEL_LABELS[d.evening.eveningEating]}`);
        if (parts.length > 0) lines.push(`  Kvöld: ${parts.join(' · ')}`);
        if (d.evening.foodAndDrink?.trim()) {
          lines.push(`  Matur og drykkur: ${d.evening.foodAndDrink.trim()}`);
        }
        const habits = d.evening.habits.filter((h) => h.answer !== null);
        if (habits.length > 0) {
          lines.push(
            `  Kvöldvenjur: ${habits.map((h) => `${h.label}: ${h.answer ? 'Já' : 'Nei'}`).join(', ')}`,
          );
        }
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}

export async function shareOrDownloadText(
  text: string,
  filename: string,
  title: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const isAbortError = (err: unknown): boolean =>
    (err instanceof DOMException && err.name === 'AbortError') ||
    (typeof err === 'object' &&
      err !== null &&
      'name' in err &&
      (err as { name?: unknown }).name === 'AbortError');

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file =
      typeof File !== 'undefined'
        ? new File([text], filename, { type: 'text/plain;charset=utf-8' })
        : null;
    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ title, files: [file] });
        return 'shared';
      } catch (err) {
        if (isAbortError(err)) return 'cancelled';
        // fall through to download
      }
    } else {
      try {
        await navigator.share({ title, text });
        return 'shared';
      } catch (err) {
        if (isAbortError(err)) return 'cancelled';
        // fall through to download
      }
    }
  }

  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return 'downloaded';
}
