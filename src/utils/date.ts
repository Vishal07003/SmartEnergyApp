/**
 * Utility functions for human-readable date & time formatting across SmartEnergyApp.
 */

export function formatDateTime(isoString?: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (isNaN(date.getTime())) {
    // If already formatted (e.g. "10 mins ago" or "10:30 AM"), return as-is
    return isoString;
  }

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);

  // If within the last 60 minutes
  if (diffMins >= 0 && diffMins < 60) {
    if (diffMins <= 1) return 'Just now';
    return `${diffMins}m ago`;
  }

  // If within today, show time
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (isToday) {
    return `Today at ${timeStr}`;
  }

  // Yesterday
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  if (isYesterday) {
    return `Yesterday at ${timeStr}`;
  }

  // Older: Month Day, Year
  const dateStr = date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });

  return `${dateStr}, ${timeStr}`;
}
