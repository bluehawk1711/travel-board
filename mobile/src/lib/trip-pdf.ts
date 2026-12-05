import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { formatMinor, UI_MESSAGES, type ItineraryPresentation, type TripCoverCredit } from '@travel-board/shared';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value?: string | null) => (value ?? '').replace(/[&<>"']/g, (char) => entities[char]);
const webUrl = (value?: string | null) => value && /^https:\/\//i.test(value) ? escape(value) : '';
function credit(credit?: TripCoverCredit | null) {
  return credit ? '<small>' + escape(credit.attribution) + ' · <a href="' + webUrl(credit.sourceUrl) +
    '">Photo source</a> · <a href="' + webUrl(credit.licenseUrl) + '">License</a></small>' : '';
}

export function canPrintTripPdf(): boolean {
  return Platform.OS === 'web' || Boolean(requireOptionalNativeModule('ExpoPrint'));
}

export async function exportTripPdf(plan: ItineraryPresentation) {
  if (!canPrintTripPdf()) {
    throw new Error(UI_MESSAGES.BOARDS.PDF_REQUIRES_UPDATE);
  }
  const Print = await import('expo-print');
  const picture = webUrl(plan.coverImageUrl);
  const days = plan.days.map((day, index) => `
    <section><h2>Day ${index + 1} · ${escape(day.title)} <small>${escape(day.date)}</small></h2>
    ${day.accommodation ? '<p>Stay · ' + escape(day.accommodation) + '</p>' : ''}
    ${day.notes ? '<p>' + escape(day.notes) + '</p>' : ''}
    ${day.spendingMinor != null && day.spendingCurrency ? '<p>' + escape(formatMinor(day.spendingMinor, day.spendingCurrency)) + ' planned</p>' : ''}
    ${plan.entries.filter((row) => row.day === index).map(({ entry }) => {
      const image = webUrl(entry.imageUrl);
      return `<article>
        <time>${escape(entry.startTime) || '—'}</time>
        ${image ? '<img src="' + image + '" alt="">' : ''}
        <div><strong>${escape(entry.title)}</strong>
        <small>${escape(entry.kind)}${entry.durationMinutes ? ' · ' + entry.durationMinutes + ' min' : ''}</small>
        ${entry.notes ? '<p>' + escape(entry.notes) + '</p>' : ''}${credit(entry.photoCredit)}</div>
        </article>`;
    }).join('')}</section>`).join('');
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    @page{margin:14mm} *{box-sizing:border-box} body{font:14px/1.5 system-ui,sans-serif;color:#17261d}
    header{padding:16px 0;border-bottom:2px solid #1a3a2c;break-inside:avoid} h1{font-size:32px;line-height:1.1;margin:6px 0}
    h2{font-size:18px;border-bottom:1px solid #b5c2b5;padding-bottom:6px;break-after:avoid}
    small{display:block;color:#4b594e;font-size:11px} h2 small{display:inline;padding-left:6px}
    header img{width:100%;height:170px;object-fit:cover;border-radius:12px} section{margin-top:18px}
    article{display:flex;gap:10px;padding:7px 0;border-bottom:1px solid #e3e8e3;break-inside:avoid}
    time{width:46px;flex:none;font-variant-numeric:tabular-nums} article img{width:55px;height:43px;object-fit:cover;border-radius:6px}
    p{white-space:pre-line;margin:4px 0} footer{padding-top:18px;color:#4b594e}
    </style><body><header>${picture ? '<img src="' + picture + '" alt="">' : ''}
      <p>Outscout · ${escape(plan.destination)}</p><h1>${escape(plan.title)}</h1>
      <p>${[plan.startDate, plan.endDate].filter(Boolean).map(escape).join(' – ')} · ${plan.days.length} days</p>
      <p>${escape(plan.description)}</p>${credit(plan.coverCredit)}</header>
    ${plan.travelers.length ? '<p>Travelers · ' + plan.travelers.map(({ name }) => escape(name)).join(', ') + '</p>' : ''}
    ${plan.budget ? '<p>Estimated trip cost · ' + escape(formatMinor(plan.budget.estimate, plan.budget.currency)) + '</p>' : ''}
    ${days}<footer>Planned with Outscout</footer></body></html>`;
  if (Platform.OS === 'web') return Print.printAsync({ html });
  if (!requireOptionalNativeModule('ExpoSharing')) return Print.printAsync({ html });
  const Sharing = await import('expo-sharing');
  if (!await Sharing.isAvailableAsync()) return Print.printAsync({ html });
  const { uri } = await Print.printToFileAsync({ html });
  return Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: plan.title, UTI: 'com.adobe.pdf' });
}
