import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { formatMinor, UI_MESSAGES, type ItineraryPresentation, type TripCoverCredit } from '@travel-board/shared';

import type { TripPlanReport } from './plan-report';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value?: string | null) => (value ?? '').replace(/[&<>"']/g, (char) => entities[char]);
const webUrl = (value?: string | null) => value && /^https:\/\//i.test(value) ? escape(value) : '';

function credit(credit?: TripCoverCredit | null) {
  return credit ? '<small>' + escape(credit.attribution) + ' · <a href="' + webUrl(credit.sourceUrl) +
    '">Photo source</a> · <a href="' + webUrl(credit.licenseUrl) + '">License</a></small>' : '';
}

function money(minor: number, currency: string): string {
  try {
    return formatMinor(minor, currency);
  } catch {
    return currency + ' ' + (minor / 100).toFixed(2);
  }
}

function clockLabel(value?: string | null): string {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return '—';
  const [hours, minutes] = value.split(':').map(Number);
  const hour = (hours ?? 0) % 12 === 0 ? 12 : (hours ?? 0) % 12;
  return hour + ':' + String(minutes ?? 0).padStart(2, '0') + ' ' + ((hours ?? 0) >= 12 ? 'PM' : 'AM');
}

function durationLabel(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '';
  const total = Math.max(1, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return total + ' min';
  return rest ? hours + ' h ' + rest + ' min' : hours + ' h';
}

function distanceLabel(meters: number | null | undefined, estimated = false): string {
  if (meters == null || !Number.isFinite(meters) || meters <= 0) return '—';
  const value = meters < 1000 ? Math.round(meters) + ' m' : (meters / 1000).toFixed(1) + ' km';
  return (estimated ? '~ ' : '') + value;
}

function kindLabel(kind: string): string {
  return ({ visit: 'Place', activity: 'Activity', meal: 'Meal', break: 'Break', stay: 'Stay', travel: 'Travel' } as Record<string, string>)[kind]
    ?? kind.charAt(0).toUpperCase() + kind.slice(1);
}

const WATERMARK = '<div class="watermark" aria-hidden="true">' + '<span>Outscout</span>'.repeat(9) + '</div>';
const SHEET_MARK = '<span class="sheet-mark" aria-hidden="true">Outscout</span>';

const BASE_CSS = `
  @page { size: A4; margin: 13mm 12mm 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    color: #18191B; background: #FFFFFF; font-size: 10.5pt; line-height: 1.5; }
  a { color: #B23C1A; text-decoration: none; }
  .watermark { position: fixed; left: -18%; top: -18%; width: 136%; height: 136%; z-index: 2; pointer-events: none;
    opacity: 0.07; transform: rotate(-28deg); display: flex; flex-direction: column; justify-content: space-around; }
  .watermark span { display: block; color: #FF5722; font-size: 32pt; font-weight: 800; letter-spacing: 10px;
    text-align: center; white-space: nowrap; line-height: 2.8; }
  .page { position: relative; z-index: 1; }
  .sheet { position: relative; padding-bottom: 9mm; }
  .sheet-mark { position: absolute; right: 7mm; bottom: 6mm; color: #121315; opacity: 0.065; font-size: 22pt;
    font-weight: 800; letter-spacing: 2px; transform: rotate(-12deg); pointer-events: none; }
  .cover { position: relative; min-height: 244mm; border-radius: 8mm; overflow: hidden; background: #121315;
    color: #FFFFFF; padding: 15mm; display: flex; flex-direction: column; justify-content: space-between;
    break-inside: avoid; break-after: page; }
  .cover-bg { position: absolute; inset: 0; }
  .cover-bg img { width: 100%; height: 100%; object-fit: cover; }
  .cover-shade { position: absolute; inset: 0;
    background: linear-gradient(180deg, rgba(8,9,11,0.34) 0%, rgba(8,9,11,0.58) 46%, rgba(8,9,11,0.95) 100%); }
  .cover-top, .cover-bottom { position: relative; z-index: 1; }
  .brand { display: flex; align-items: center; gap: 3mm; }
  .brand-dot { width: 4mm; height: 4mm; border-radius: 50%; background: #FF5722; display: inline-block; }
  .brand-name { font-size: 12pt; font-weight: 800; letter-spacing: 2.4px; text-transform: uppercase; color: #FFFFFF; }
  .brand-tag { margin-left: auto; padding: 1.4mm 4mm; border: 1px solid rgba(255,255,255,0.34);
    border-radius: 999px; background: rgba(255,255,255,0.12); font-size: 8pt; font-weight: 800;
    letter-spacing: 1.4px; text-transform: uppercase; color: #FFFFFF; }
  .cover-kicker { margin: 0 0 3mm; font-size: 9pt; font-weight: 800; letter-spacing: 2px; text-transform: uppercase;
    color: #FFB39D; }
  .cover h1 { margin: 0 0 5mm; max-width: 165mm; font-size: 34pt; line-height: 1.04; font-weight: 800;
    letter-spacing: -1.1px; color: #FFFFFF; }
  .cover-dates { margin: 0 0 4mm; font-size: 12pt; font-weight: 600; color: #F1F2F4; }
  .cover-desc { margin: 0 0 6mm; max-width: 150mm; font-size: 10.5pt; line-height: 1.6; color: #D8DBE0; white-space: pre-line; }
  .cover-chips { display: flex; flex-wrap: wrap; gap: 2.5mm; margin-top: 5mm; }
  .chip { display: inline-block; padding: 1.8mm 3.6mm; border: 1px solid rgba(255,255,255,0.28);
    border-radius: 999px; background: rgba(255,255,255,0.13); font-size: 8.6pt; font-weight: 700; color: #FFFFFF; }
  .cover-foot { margin-top: 5mm; font-size: 8.5pt; color: #BFC4CC; }
  .section-head { margin: 0 0 5mm; break-after: avoid; }
  .eyebrow { font-size: 8pt; font-weight: 800; letter-spacing: 1.8px; text-transform: uppercase; color: #FF5722; }
  h2 { margin: 1.5mm 0 0; font-size: 20pt; line-height: 1.14; font-weight: 800; letter-spacing: -0.5px; color: #18191B; }
  h3 { margin: 0 0 3mm; font-size: 12pt; line-height: 1.25; font-weight: 800; letter-spacing: -0.2px; color: #18191B; }
  .stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; }
  .stat { padding: 4mm; border: 1px solid #E8E1D7; border-radius: 4mm; background: #F8F5EF; break-inside: avoid; }
  .stat-label { font-size: 7.4pt; font-weight: 800; letter-spacing: 1.2px; text-transform: uppercase; color: #77716A; }
  .stat-value { margin-top: 1.5mm; font-size: 15pt; line-height: 1.15; font-weight: 800; color: #18191B;
    font-variant-numeric: tabular-nums; letter-spacing: -0.3px; }
  .stat-note { margin-top: 1mm; font-size: 7.6pt; color: #77716A; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; margin-top: 4mm; }
  .panel { padding: 5mm; border: 1px solid #E8E1D7; border-radius: 4.5mm; background: #FFFFFF; break-inside: avoid; }
  .panel + .panel { margin-top: 4mm; }
  .panel.budget-breakdown { break-inside: auto; }
  .detail-row { display: flex; justify-content: space-between; gap: 4mm; padding: 2.3mm 0; border-bottom: 1px solid #F0EBE3; }
  .detail-row:last-child { border-bottom: 0; padding-bottom: 0; }
  .detail-label { font-size: 8.4pt; font-weight: 700; color: #7A746D; flex: none; }
  .detail-value { font-size: 9.4pt; font-weight: 700; color: #18191B; text-align: right; }
  .budget-total { font-size: 22pt; line-height: 1.05; font-weight: 800; letter-spacing: -0.7px; color: #18191B;
    font-variant-numeric: tabular-nums; }
  .budget-sub { margin: 1.5mm 0 4mm; font-size: 8.8pt; color: #77716A; }
  .budget-bar { height: 2.4mm; border-radius: 999px; overflow: hidden; background: #EEE9E1; display: flex; margin-bottom: 2mm; }
  .budget-actual { height: 100%; background: #18191B; }
  .budget-planned { height: 100%; background: #FFB39D; }
  .budget-meta { display: flex; justify-content: space-between; gap: 3mm; font-size: 8.6pt; color: #77716A; }
  .budget-meta strong { color: #18191B; }
  .cat-row { margin: 3.2mm 0 0; break-inside: avoid; }
  .cat-top { display: flex; justify-content: space-between; gap: 3mm; margin-bottom: 1.4mm; font-size: 9pt; }
  .cat-name { font-weight: 700; color: #18191B; }
  .cat-amount { color: #666B73; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .cat-amount.over { color: #B42318; font-weight: 700; }
  .track { height: 2mm; border-radius: 999px; overflow: hidden; background: #EEE9E1; }
  .fill { height: 100%; border-radius: 999px; background: #FF5722; }
  .day { margin: 0 0 6mm; border: 1px solid #E8E1D7; border-radius: 5mm; overflow: hidden; background: #FFFFFF;
    break-inside: auto; }
  .day-head { display: flex; align-items: center; gap: 3.5mm; padding: 4mm 4.5mm; border-bottom: 1px solid #EFEAE2;
    break-after: avoid; }
  .day-num { width: 10mm; height: 10mm; flex: none; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; color: #FFFFFF; font-size: 11pt; font-weight: 800; font-variant-numeric: tabular-nums; }
  .day-title { flex: 1; min-width: 0; }
  .day-title h3 { margin: 0; font-size: 13.5pt; }
  .day-sub { margin: 1mm 0 0; font-size: 8.6pt; color: #77716A; }
  .day-metrics { flex: none; text-align: right; font-size: 8.2pt; line-height: 1.55; color: #666B73; }
  .day-body { padding: 4mm 4.5mm 4.5mm; }
  .day-note { margin: 0 0 2.5mm; font-size: 9.2pt; color: #4E535B; white-space: pre-line; }
  .day-note strong { color: #18191B; }
  .stops { margin-top: 2mm; }
  .stop { display: flex; align-items: flex-start; gap: 2.8mm; margin: 2.6mm 0; break-inside: avoid; }
  .stop-time { width: 15mm; flex: none; padding-top: 1mm; font-size: 8.6pt; font-weight: 800; color: #18191B;
    font-variant-numeric: tabular-nums; }
  .stop-dot { width: 7mm; height: 7mm; flex: none; margin-top: 0.5mm; border-radius: 50%; display: flex;
    align-items: center; justify-content: center; color: #FFFFFF; font-size: 8.2pt; font-weight: 800; }
  .stop-card { flex: 1; display: flex; align-items: flex-start; gap: 3mm; padding: 3mm; border: 1px solid #EEE8DF;
    border-radius: 3.6mm; background: #FAF8F4; }
  .stop-img { width: 18mm; height: 16mm; flex: none; border-radius: 2.6mm; object-fit: cover; }
  .stop-icon { width: 18mm; height: 16mm; flex: none; border-radius: 2.6mm; display: flex; align-items: center;
    justify-content: center; font-size: 12pt; font-weight: 800; }
  .stop-info { flex: 1; min-width: 0; }
  .stop-name { font-size: 10.4pt; line-height: 1.3; font-weight: 800; color: #18191B; }
  .stop-meta { margin-top: 0.9mm; font-size: 8.2pt; color: #77716A; }
  .stop-notes { margin: 1.5mm 0 0; font-size: 8.8pt; line-height: 1.45; color: #4E535B; white-space: pre-line; }
  .leg { display: inline-flex; align-items: center; gap: 2mm; margin: 0.5mm 0 1.5mm 104px; padding: 1.4mm 3mm;
    border: 1px dashed #DED5C8; border-radius: 999px; background: #F8F5EF; font-size: 8.2pt; font-weight: 700;
    color: #5F646C; break-inside: avoid; }
  .leg-arrow { color: #FF5722; font-weight: 800; }
  .empty-day { margin: 0; padding: 3.5mm; border: 1px dashed #DED5C8; border-radius: 3.5mm; background: #FAF8F4;
    font-size: 9pt; color: #77716A; }
  .unscheduled-row { display: flex; justify-content: space-between; gap: 4mm; padding: 2.6mm 0;
    border-bottom: 1px solid #F0EBE3; font-size: 9.4pt; }
  .unscheduled-row:last-child { border-bottom: 0; }
  .unscheduled-name { font-weight: 700; color: #18191B; }
  .unscheduled-meta { color: #77716A; text-align: right; }
  .footer { margin-top: 7mm; padding-top: 4mm; border-top: 1px solid #E8E1D7; display: flex; justify-content: space-between;
    gap: 4mm; font-size: 8.2pt; color: #77716A; }
  .footer strong { color: #18191B; letter-spacing: 1.6px; }
  .muted { color: #77716A; font-size: 9pt; }
  @media print { .sheet, .panel, .day { box-shadow: none; } }
`;

function documentShell(inner: string, planTitle: string): string {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escape(planTitle) + ' · Outscout</title><style>' + BASE_CSS + '</style></head><body>' +
    WATERMARK + '<main class="page">' + inner +
    '<footer class="footer"><span>Planned with <strong>OUTSCOUT</strong> · outscout.app</span>' +
    '<span>Private trip plan · ' + escape(new Date().toISOString().slice(0, 10)) + '</span></footer>' +
    '<span class="sheet-mark" aria-hidden="true">Outscout</span></main></body></html>';
}

function coverHtml(input: {
  title: string;
  destination?: string | null;
  dateLabel?: string | null;
  description?: string | null;
  coverImageUrl?: string | null;
  coverCredit?: TripCoverCredit | null;
  chips: string[];
  foot?: string | null;
}): string {
  const picture = webUrl(input.coverImageUrl);
  return '<section class="cover">' +
    (picture ? '<div class="cover-bg"><img src="' + picture + '" alt=""></div>' : '') +
    '<div class="cover-shade"></div>' +
    '<div class="cover-top"><div class="brand"><span class="brand-dot"></span><span class="brand-name">Outscout</span>' +
    '<span class="brand-tag">Trip plan</span></div></div>' +
    '<div class="cover-bottom">' +
    '<p class="cover-kicker">' + escape(input.destination || 'Travel plan') + '</p>' +
    '<h1>' + escape(input.title) + '</h1>' +
    (input.dateLabel ? '<p class="cover-dates">' + escape(input.dateLabel) + '</p>' : '') +
    (input.description ? '<p class="cover-desc">' + escape(input.description) + '</p>' : '') +
    '<div class="cover-chips">' + input.chips.map((chip) => '<span class="chip">' + escape(chip) + '</span>').join('') + '</div>' +
    (input.coverCredit || input.foot
      ? '<div class="cover-foot">' + (input.foot ? escape(input.foot) : '') +
        (input.foot && input.coverCredit ? ' · ' : '') + credit(input.coverCredit) + '</div>'
      : '') +
    '</div></section>';
}

function renderReportHtml(report: TripPlanReport): string {
  const budget = report.budget;
  const summaryChips = [
    report.days.length + ' ' + (report.days.length === 1 ? 'day' : 'days'),
    report.placeCount + ' ' + (report.placeCount === 1 ? 'place' : 'places'),
    report.distanceMeters > 0 ? distanceLabel(report.distanceMeters, report.estimatedDistance) : null,
    report.travelMinutes > 0 ? durationLabel(report.travelMinutes) + ' travel' : null,
    budget ? money(budget.estimateMinor, budget.currency) : null,
  ].filter((value): value is string => Boolean(value));

  const stats = [
    ['Days', String(report.days.length), ''],
    ['Places', String(report.placeCount), ''],
    ['Distance', report.distanceMeters > 0 ? distanceLabel(report.distanceMeters, report.estimatedDistance) : '—', report.estimatedDistance ? 'Straight-line estimate' : 'Route distance'],
    ['Travel time', report.travelMinutes > 0 ? durationLabel(report.travelMinutes) : '—', 'Across all days'],
    ['Activity time', report.activityMinutes > 0 ? durationLabel(report.activityMinutes) : '—', 'Scheduled visits'],
    ['Budget', budget ? money(budget.estimateMinor, budget.currency) : 'Not set', budget ? 'Estimated trip cost' : 'Add expenses in Budget'],
  ].map(([label, value, note]) =>
    '<div class="stat"><div class="stat-label">' + escape(label) + '</div><div class="stat-value">' +
    escape(value) + '</div>' + (note ? '<div class="stat-note">' + escape(note) + '</div>' : '') + '</div>',
  ).join('');

  const detailRows: [string, string][] = [
    ['Destination', report.destination || 'Open destination'],
    ['Dates', report.dateRangeLabel || 'Dates open'],
    ['Curated by', report.ownerName],
    ['Travelers', report.travelers.join(', ') || report.memberCount + ' members'],
    ['Places', report.placeCount + ' ' + (report.placeCount === 1 ? 'place' : 'places') + ' across ' + report.days.length + ' ' + (report.days.length === 1 ? 'day' : 'days')],
    ['Trip board', report.days.length + ' ' + (report.days.length === 1 ? 'day' : 'days') + (report.unscheduled.length ? ' + ' + report.unscheduled.length + ' unscheduled' : '')],
  ];
  const details = detailRows.map(([label, value]) =>
    '<div class="detail-row"><span class="detail-label">' + escape(label) + '</span><span class="detail-value">' +
    escape(value) + '</span></div>',
  ).join('');

  let budgetPanel = '<div class="panel"><h3>Budget snapshot</h3><p class="muted">No budget has been added to this board yet.</p></div>';
  let budgetBreakdown = '';
  if (budget) {
    const limit = budget.limitMinor;
    const actualWidth = limit && limit > 0 ? Math.min(100, (budget.actualMinor / limit) * 100) : 0;
    const plannedWidth = limit && limit > 0 ? Math.min(100 - actualWidth, (budget.plannedMinor / limit) * 100) : 0;
    const remaining = budget.remainingMinor == null ? null : budget.remainingMinor;
    const over = remaining != null && remaining < 0;
    budgetPanel = '<div class="panel"><h3>Budget snapshot</h3>' +
      '<div class="budget-total">' + escape(money(budget.estimateMinor, budget.currency)) + '</div>' +
      '<div class="budget-sub">Estimated total · ' + budget.travelerCount + ' ' +
      (budget.travelerCount === 1 ? 'traveler' : 'travelers') + ' · ' + escape(money(budget.perPersonMinor, budget.currency)) + ' per person</div>' +
      (limit != null && limit > 0
        ? '<div class="budget-bar"><div class="budget-actual" style="width:' + actualWidth.toFixed(1) + '%"></div>' +
          '<div class="budget-planned" style="width:' + plannedWidth.toFixed(1) + '%"></div></div>' +
          '<div class="budget-meta"><span>Actual <strong>' + escape(money(budget.actualMinor, budget.currency)) +
          '</strong></span><span>Planned <strong>' + escape(money(budget.plannedMinor, budget.currency)) +
          '</strong></span><span>Limit <strong>' + escape(money(limit, budget.currency)) + '</strong></span></div>' +
          '<div class="budget-meta" style="margin-top:2.5mm"><span>Remaining</span><span><strong' +
          (over ? ' style="color:#B42318"' : '') + '>' + escape(money(Math.abs(remaining ?? 0), budget.currency)) +
          (over ? ' over' : '') + '</strong></span></div>'
        : '<div class="budget-meta"><span>Actual <strong>' + escape(money(budget.actualMinor, budget.currency)) +
          '</strong></span><span>Planned <strong>' + escape(money(budget.plannedMinor, budget.currency)) + '</strong></span></div>') +
      '</div>';

    const categories = budget.categories.filter((row) => row.totalMinor > 0 || (row.limitMinor ?? 0) > 0);
    if (categories.length) {
      budgetBreakdown = '<div class="panel budget-breakdown"><h3>Budget breakdown</h3>' + categories.map((row) => {
        const max = Math.max(row.totalMinor, row.limitMinor ?? 0, 1);
        const width = Math.min(100, (row.totalMinor / max) * 100);
        const isOver = row.limitMinor != null && row.limitMinor > 0 && row.totalMinor > row.limitMinor;
        return '<div class="cat-row"><div class="cat-top"><span class="cat-name">' + escape(row.name || 'Other') +
          '</span><span class="cat-amount' + (isOver ? ' over' : '') + '">' + escape(money(row.totalMinor, budget.currency)) +
          (row.limitMinor != null && row.limitMinor > 0 ? ' / ' + escape(money(row.limitMinor, budget.currency)) : '') +
          '</span></div><div class="track"><div class="fill" style="width:' + width.toFixed(1) + '%"></div></div></div>';
      }).join('') + '</div>';
    }
  }

  const dayHtml = report.days.map((day, index) => {
    const meta = [
      day.startTime ? clockLabel(day.startTime) + (day.endTime ? ' – ' + clockLabel(day.endTime) : '') : null,
      day.distanceMeters > 0 ? distanceLabel(day.distanceMeters, day.estimatedDistance) : null,
      day.travelMinutes > 0 ? durationLabel(day.travelMinutes) + ' travel' : null,
      day.spendingMinor != null && day.spendingCurrency ? money(day.spendingMinor, day.spendingCurrency) + ' planned' : null,
    ].filter((value): value is string => Boolean(value));
    const stops = day.stops.map((stop, stopIndex) => {
      const stopMeta = [
        kindLabel(stop.kind),
        stop.durationMinutes ? durationLabel(stop.durationMinutes) : null,
        stop.city,
        stop.category,
        stop.costMinor != null ? money(stop.costMinor, report.currency) : null,
      ].filter((value): value is string => Boolean(value));
      const picture = webUrl(stop.imageUrl);
      const image = picture
        ? '<img class="stop-img" src="' + picture + '" alt="">'
        : '<div class="stop-icon" style="background:' + stop.iconColor + '1F;color:' + stop.iconColor + '">' +
          escape(stop.title.slice(0, 1).toUpperCase()) + '</div>';
      const leg = stop.legDistanceMeters != null
        ? '<div class="leg"><span class="leg-arrow">→</span> Travel ' +
          escape(distanceLabel(stop.legDistanceMeters, stop.legEstimated)) +
          (stop.legDurationMinutes ? ' · ' + escape((stop.legEstimated ? 'est. ' : '') + durationLabel(stop.legDurationMinutes)) : '') +
          (stop.legEstimated ? ' · straight-line estimate' : '') + '</div>'
        : '';
      return '<div class="stop"><div class="stop-time">' + escape(clockLabel(stop.startTime)) +
        '</div><div class="stop-dot" style="background:' + day.accent + '">' + (stopIndex + 1) +
        '</div><div class="stop-card">' + image + '<div class="stop-info"><div class="stop-name">' +
        escape(stop.title) + '</div>' + (stopMeta.length ? '<div class="stop-meta">' + escape(stopMeta.join(' · ')) + '</div>' : '') +
        (stop.notes ? '<p class="stop-notes">' + escape(stop.notes) + '</p>' : '') +
        (stop.photoCredit ? '<small>' + credit(stop.photoCredit) + '</small>' : '') +
        '</div></div></div>' + leg;
    }).join('');
    return '<article class="day">' +
      '<div class="day-head" style="background:' + day.accent + '10">' +
      '<div class="day-num" style="background:' + day.accent + '">' + (index + 1) + '</div>' +
      '<div class="day-title"><h3>' + escape(day.title) + '</h3><p class="day-sub">' +
      escape([day.dateLabel || 'Date open', day.stops.length + ' ' + (day.stops.length === 1 ? 'place' : 'places')].join(' · ')) +
      '</p></div>' + (meta.length ? '<div class="day-metrics">' + meta.map((row) => '<div>' + escape(row) + '</div>').join('') + '</div>' : '') +
      '</div><div class="day-body">' +
      (day.accommodation ? '<p class="day-note"><strong>Stay ·</strong> ' + escape(day.accommodation) + '</p>' : '') +
      (day.notes ? '<p class="day-note">' + escape(day.notes) + '</p>' : '') +
      (day.stops.length ? '<div class="stops">' + stops + '</div>' : '<p class="empty-day">No places planned for this day yet.</p>') +
      '</div></article>';
  }).join('');

  const unscheduled = report.unscheduled.length
    ? '<section class="sheet"><div class="section-head"><div class="eyebrow">Still to schedule</div><h2>Unscheduled places</h2></div>' +
      '<div class="panel">' + report.unscheduled.map((place) =>
        '<div class="unscheduled-row"><span class="unscheduled-name">' + escape(place.title) + '</span>' +
        '<span class="unscheduled-meta">' + escape([place.city, place.category].filter(Boolean).join(' · ') || 'Place') + '</span></div>',
      ).join('') + '</div></section>'
    : '';

  const body = coverHtml({
    title: report.title,
    destination: report.destination,
    dateLabel: report.dateRangeLabel,
    description: report.description,
    coverImageUrl: report.coverImageUrl,
    coverCredit: report.coverCredit,
    chips: summaryChips,
    foot: 'Curated by ' + report.ownerName,
  }) +
    '<section class="sheet"><div class="section-head"><div class="eyebrow">Trip overview</div><h2>Plan at a glance</h2></div>' +
    '<div class="stat-grid">' + stats + '</div>' +
    '<div class="grid-2"><div class="panel"><h3>Trip details</h3>' + details + '</div>' + budgetPanel + '</div>' +
    budgetBreakdown + '</section>' +
    '<section class="sheet"><div class="section-head"><div class="eyebrow">Day by day</div><h2>Full itinerary</h2>' +
    '<p class="muted">' + report.days.length + ' ' + (report.days.length === 1 ? 'day' : 'days') +
    ' · ' + report.placeCount + ' ' + (report.placeCount === 1 ? 'place' : 'places') +
    (report.estimatedDistance ? ' · ~ marks a straight-line estimate' : '') + '</p></div>' +
    (dayHtml || '<p class="empty-day">No trip days have been planned yet.</p>') +
    '</section>' + unscheduled + SHEET_MARK;

  return documentShell(body, report.title);
}

function renderPresentationHtml(plan: ItineraryPresentation): string {
  const days = plan.days ?? [];
  const entries = plan.entries ?? [];
  const travelers = plan.travelers ?? [];
  const cover = webUrl(plan.coverImageUrl);
  const dateLabel = [plan.startDate, plan.endDate].filter(Boolean).map((value) => formatShortDate(String(value))).join(' – ');
  const dayHtml = days.map((day, index) => {
    const rows = entries.filter((row) => row.day === index);
    const stops = rows.map(({ entry }) => {
      const image = webUrl(entry.imageUrl);
      return '<div class="stop"><div class="stop-time">' + escape(clockLabel(entry.startTime)) +
        '</div><div class="stop-dot" style="background:#FF5722">·</div><div class="stop-card">' +
        (image ? '<img class="stop-img" src="' + image + '" alt="">' : '<div class="stop-icon" style="background:#FFE3D6;color:#B23C1A">' +
          escape(entry.title.slice(0, 1).toUpperCase()) + '</div>') +
        '<div class="stop-info"><div class="stop-name">' + escape(entry.title) + '</div>' +
        '<div class="stop-meta">' + escape([kindLabel(entry.kind), durationLabel(entry.durationMinutes)].filter(Boolean).join(' · ')) + '</div>' +
        (entry.notes ? '<p class="stop-notes">' + escape(entry.notes) + '</p>' : '') +
        (entry.photoCredit ? '<small>' + credit(entry.photoCredit) + '</small>' : '') + '</div></div></div>';
    }).join('');
    return '<article class="day"><div class="day-head" style="background:#FFF4EE">' +
      '<div class="day-num" style="background:#FF5722">' + (index + 1) + '</div>' +
      '<div class="day-title"><h3>' + escape(day.title) + '</h3><p class="day-sub">' +
      escape([day.date ? formatShortDate(day.date) : 'Date open', rows.length + ' ' + (rows.length === 1 ? 'stop' : 'stops')].join(' · ')) +
      '</p></div></div><div class="day-body">' +
      (day.accommodation ? '<p class="day-note"><strong>Stay ·</strong> ' + escape(day.accommodation) + '</p>' : '') +
      (day.notes ? '<p class="day-note">' + escape(day.notes) + '</p>' : '') +
      (stops ? '<div class="stops">' + stops + '</div>' : '<p class="empty-day">No places planned for this day yet.</p>') +
      '</div></article>';
  }).join('');
  const budget = plan.budget
    ? '<div class="panel"><h3>Budget snapshot</h3><div class="budget-total">' +
      escape(money(plan.budget.estimate, plan.budget.currency)) + '</div><div class="budget-sub">Estimated trip cost' +
      (plan.budget.actual ? ' · ' + escape(money(plan.budget.actual, plan.budget.currency)) + ' actual' : '') + '</div></div>'
    : '';
  const body = coverHtml({
    title: plan.title,
    destination: plan.destination,
    dateLabel: dateLabel || null,
    description: plan.description,
    coverImageUrl: cover,
    coverCredit: plan.coverCredit,
    chips: [
      days.length + ' ' + (days.length === 1 ? 'day' : 'days'),
      entries.length + ' ' + (entries.length === 1 ? 'stop' : 'stops'),
      plan.budget ? money(plan.budget.estimate, plan.budget.currency) : '',
    ].filter(Boolean),
  }) +
    '<section class="sheet"><div class="section-head"><div class="eyebrow">Trip overview</div><h2>' + escape(plan.title) + '</h2>' +
    '<p class="muted">' + escape([plan.destination, dateLabel].filter(Boolean).join(' · ') || 'Trip plan') + '</p></div>' +
    (travelers.length ? '<div class="panel"><h3>Travelers</h3><p class="muted">' +
      escape(travelers.map((traveler) => traveler.name).join(', ')) + '</p></div>' : '') +
    budget + '</section>' +
    '<section class="sheet"><div class="section-head"><div class="eyebrow">Day by day</div><h2>Full itinerary</h2></div>' +
    (dayHtml || '<p class="empty-day">No trip days have been planned yet.</p>') + '</section>' + SHEET_MARK;
  return documentShell(body, plan.title);
}

function formatShortDate(value: string): string {
  const date = new Date(value.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return value;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return months[date.getUTCMonth()] + ' ' + date.getUTCDate() + ', ' + date.getUTCFullYear();
}

async function printHtml(html: string, title: string) {
  if (!canPrintTripPdf()) {
    throw new Error(UI_MESSAGES.BOARDS.PDF_REQUIRES_UPDATE);
  }
  const Print = await import('expo-print');
  if (Platform.OS === 'web') return Print.printAsync({ html });
  if (!requireOptionalNativeModule('ExpoSharing')) return Print.printAsync({ html });
  const Sharing = await import('expo-sharing');
  if (!await Sharing.isAvailableAsync()) return Print.printAsync({ html });
  const { uri } = await Print.printToFileAsync({ html });
  return Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' });
}

export function canPrintTripPdf(): boolean {
  return Platform.OS === 'web' || Boolean(requireOptionalNativeModule('ExpoPrint'));
}

export async function exportTripPdf(plan: ItineraryPresentation) {
  return printHtml(renderPresentationHtml(plan), plan.title);
}

export async function exportPlanReportPdf(report: TripPlanReport) {
  return printHtml(renderReportHtml(report), report.title);
}
