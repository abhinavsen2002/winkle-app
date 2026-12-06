import { Share } from '@capacitor/share';
import { APP_NAME, STORE_URL, WEBSITE } from '../config';

/** The web app works in any browser, so it's the link that always opens. Falls back to the store page. */
function shareLink(): string {
  return WEBSITE || STORE_URL;
}

export function inviteText(cityName?: string): string {
  const where = cityName ? ` in ${cityName}` : '';
  return `I just joined ${APP_NAME}${where}: a dating app with no likes, no games and no ghosting, like meeting someone in person. We're gathering people city by city, and it's lonely until enough of us are here. Come say hi: ${shareLink()}`;
}

/** Opens the system share sheet. Falls back to copying the invite. Returns what happened. */
export async function shareInvite(cityName?: string): Promise<'shared' | 'copied' | 'cancelled'> {
  const text = inviteText(cityName);
  try {
    const can = await Share.canShare();
    if (can.value) {
      await Share.share({ title: APP_NAME, text, dialogTitle: `Invite someone to ${APP_NAME}` });
      return 'shared';
    }
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message))) return 'cancelled';
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    window.prompt('Copy this invite and send it to someone:', text);
    return 'copied';
  }
}
