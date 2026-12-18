import type { ChecklistItem } from './types';

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

export function floorLabel(floor: number): string {
  return `Floor ${floor}`;
}

export function checklistDoneCount(checklist: ChecklistItem[] | undefined | null): number {
  if (!checklist) return 0;
  return checklist.filter((entry) => entry.done).length;
}

export function checklistSummary(checklist: ChecklistItem[] | undefined | null): string {
  const total = checklist?.length ?? 0;
  if (total === 0) return 'No checklist';
  const done = checklistDoneCount(checklist);
  return `${done} of ${total} tasks done`;
}

export function roleLabel(role: 'staff' | 'admin'): string {
  return role === 'admin' ? 'Administrator' : 'Cleaning staff';
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : (plural ?? `${singular}s`)}`;
}
