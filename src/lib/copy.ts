import { READY_TOTAL } from '../config';
import type { CityStats } from '../types';

export interface Mood {
  tone: 'lonely' | 'warming' | 'ready';
  title: string;
  body: string;
}

/** The one message on the city page. Kind, honest, never salesy. */
export function moodFor(cityName: string, s: CityStats): Mood {
  const left = Math.max(0, READY_TOTAL - s.total);

  if (left === 0) {
    return {
      tone: 'ready',
      title: `${cityName} has enough of us!`,
      body: "That's it. We're getting introductions ready for your city, and you'll be among the very first to know.",
    };
  }
  if (s.total < READY_TOTAL / 2) {
    return {
      tone: 'lonely',
      title: "We aren't ready yet",
      body: "It's lonely here. We need more people to get started.",
    };
  }
  return {
    tone: 'warming',
    title: "We aren't ready yet",
    body: `It's getting less lonely, but we still need more people to get started. ${left} more and ${cityName} opens.`,
  };
}

/** Gentle nudge to invite. Null when the city is already open. */
export function needLine(cityName: string, s: CityStats): string | null {
  if (s.total >= READY_TOTAL) return null;
  return `Know someone in ${cityName}? Every new person brings your city closer.`;
}

export function welcomeFlash(cityName: string, spot: number): string {
  if (spot === 1) return `You're the very first person in ${cityName}. Thank you for being first!`;
  return `You're the ${ordinal(spot)} person to join ${cityName}.`;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** "Pune, Maharashtra, India" -> "Maharashtra, India" (what follows the city name). */
export function cityPlace(label: string): string {
  return label.split(',').slice(1).map((p) => p.trim()).filter(Boolean).join(', ');
}
