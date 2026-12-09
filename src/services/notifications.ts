import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { formatINR } from '../../shared/financeEngine';
import type { UpcomingDueItem } from '../../shared/financeEngine';

export async function syncDueDateNotifications(
  dues: UpcomingDueItem[],
  enabled: boolean
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }
    if (!enabled || dues.length === 0) return;

    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return;

    const now = new Date();
    const notifications = dues
      .map((due, idx) => {
        const dueDate = new Date(`${due.dueDate}T09:00:00`);
        // Remind 2 days prior at 9:00 AM (or tomorrow 9 AM if due within 2 days)
        const trigger = new Date(dueDate.getTime() - 2 * 86400000);
        if (trigger <= now) {
          trigger.setTime(now.getTime() + (idx + 1) * 60_000);
        }
        return {
          id: 1000 + idx,
          title: `Upcoming ${due.kind}: ${due.title}`,
          body: `${formatINR(due.amount)} due on ${due.dueDate}. Tap to review in ArthaLedger.`,
          schedule: { at: trigger },
        };
      })
      .slice(0, 12);

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // non-fatal if notifications unavailable
  }
}
