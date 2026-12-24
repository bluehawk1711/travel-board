import type { ComponentProps } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import { driveDistance, driveTime, formatMinor, UI_MESSAGES } from '@travel-board/shared';

import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatClock } from '@/lib/board-display';
import type { TripPlanReport } from '@/lib/plan-report';
import { dayBorder, dayTint } from '@/lib/place-visuals';
import { TripError, TripPanel, tripStyles } from './workspace-controls';

function money(minor: number, currency: string): string {
  try {
    return formatMinor(minor, currency);
  } catch {
    return currency + ' ' + (minor / 100).toFixed(2);
  }
}

function durationLabel(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  return driveTime(minutes * 60);
}

function distanceLabel(meters: number, estimated: boolean): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  return (estimated ? '~ ' : '') + driveDistance(meters);
}

function kindLabel(kind: string): string {
  return ({ visit: 'Place', activity: 'Activity', meal: 'Meal', break: 'Break', stay: 'Stay', travel: 'Travel' } as Record<string, string>)[kind]
    ?? kind.charAt(0).toUpperCase() + kind.slice(1);
}

function clockLabel(value: string | null): string {
  return formatClock(value) ?? '—';
}

function InfoRow({ icon, label, value }: {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  value: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.infoRow}>
      <View style={[styles.infoIcon, { backgroundColor: theme.backgroundElement }]}>
        <MaterialCommunityIcons name={icon} size={15} color={theme.textSecondary} />
      </View>
      <View style={tripStyles.grow}>
        <ThemedText type="small" themeColor="textSecondary">{label}</ThemedText>
        <ThemedText type="smallBold">{value}</ThemedText>
      </View>
    </View>
  );
}

function BudgetOverview({ report, onOpenBudget }: { report: TripPlanReport; onOpenBudget?: () => void }) {
  const theme = useTheme();
  const budget = report.budget;
  if (!budget) return null;
  const limit = budget.limitMinor;
  const hasLimit = limit != null && limit > 0;
  const actualPercent = hasLimit ? Math.min(100, (budget.actualMinor / limit) * 100) : 0;
  const plannedPercent = hasLimit ? Math.min(100 - actualPercent, (budget.plannedMinor / limit) * 100) : 0;
  const remaining = budget.remainingMinor;
  const over = remaining != null && remaining < 0;
  const categories = budget.categories.filter((row) => row.totalMinor > 0 || (row.limitMinor ?? 0) > 0);
  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
      <View style={styles.cardHeader}>
        <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Budget overview</ThemedText>
        {onOpenBudget ? (
          <PillButton compact variant="ghost" label="Open budget" onPress={onOpenBudget} />
        ) : null}
      </View>
      <View style={styles.budgetTotalRow}>
        <View style={tripStyles.grow}>
          <ThemedText type="small" themeColor="textSecondary">Estimated trip cost</ThemedText>
          <ThemedText style={[styles.budgetTotal, { color: theme.text }]}>{money(budget.estimateMinor, budget.currency)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {budget.travelerCount} {budget.travelerCount === 1 ? 'traveler' : 'travelers'} · {money(budget.perPersonMinor, budget.currency)} per person
          </ThemedText>
        </View>
        {hasLimit && remaining != null ? (
          <View style={[styles.remainingPill, { backgroundColor: over ? `${theme.danger}18` : `${theme.accent}18` }]}>
            <ThemedText type="smallBold" style={{ color: over ? theme.danger : theme.accent }}>
              {over ? money(Math.abs(remaining), budget.currency) + ' over' : money(remaining, budget.currency) + ' left'}
            </ThemedText>
          </View>
        ) : null}
      </View>
      {hasLimit ? (
        <View style={styles.progressWrap}>
          <View style={[styles.progressTrack, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.progressFill, { width: `${actualPercent}%`, backgroundColor: theme.text }]} />
            <View style={[styles.progressFill, styles.progressPlanned, { width: `${plannedPercent}%`, backgroundColor: theme.accent }]} />
          </View>
          <View style={styles.progressLegend}>
            <ThemedText type="small" themeColor="textSecondary">Actual {money(budget.actualMinor, budget.currency)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">Planned {money(budget.plannedMinor, budget.currency)}</ThemedText>
            <ThemedText type="smallBold">Limit {money(limit, budget.currency)}</ThemedText>
          </View>
        </View>
      ) : (
        <View style={styles.budgetPlainRow}>
          <ThemedText type="small" themeColor="textSecondary">Actual {money(budget.actualMinor, budget.currency)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">Planned {money(budget.plannedMinor, budget.currency)}</ThemedText>
        </View>
      )}
      {categories.length > 0 ? (
        <View style={styles.categoryList}>
          {categories.map((row) => {
            const max = Math.max(row.totalMinor, row.limitMinor ?? 0, 1);
            const width = Math.min(100, (row.totalMinor / max) * 100);
            const overLimit = row.limitMinor != null && row.limitMinor > 0 && row.totalMinor > row.limitMinor;
            return (
              <View key={row.name || 'Other'} style={styles.categoryRow}>
                <View style={styles.categoryTop}>
                  <ThemedText type="smallBold" numberOfLines={1} style={tripStyles.grow}>
                    {row.name || 'Other'}
                  </ThemedText>
                  <ThemedText type="small" themeColor={overLimit ? 'danger' : 'textSecondary'}>
                    {money(row.totalMinor, budget.currency)}
                    {row.limitMinor != null && row.limitMinor > 0 ? ` / ${money(row.limitMinor, budget.currency)}` : ''}
                  </ThemedText>
                </View>
                <View style={[styles.categoryTrack, { backgroundColor: theme.backgroundElement }]}>
                  <View style={[styles.categoryFill, {
                    width: `${width}%`,
                    backgroundColor: overLimit ? theme.danger : theme.accent,
                  }]} />
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export function TripPlanReportView({
  report,
  member,
  canEdit,
  canShare,
  canPdf,
  exporting,
  pdfError,
  busy,
  outdated,
  budgetLoading,
  budgetError,
  onDownloadPdf,
  onGenerate,
  onPresentation,
  onAddActivity,
  onEditDay,
  onStop,
  onOpenBudget,
  onRetryBudget,
  onRefreshPlan,
}: {
  report: TripPlanReport;
  member: boolean;
  canEdit: boolean;
  canShare: boolean;
  canPdf: boolean;
  exporting: boolean;
  pdfError?: string;
  busy?: boolean;
  outdated?: boolean;
  budgetLoading?: boolean;
  budgetError?: string;
  onDownloadPdf: () => void;
  onGenerate?: () => void;
  onPresentation?: () => void;
  onAddActivity?: () => void;
  onEditDay?: (dayId: string) => void;
  onStop?: (itemId: string) => void;
  onOpenBudget?: () => void;
  onRetryBudget?: () => void;
  onRefreshPlan?: () => void;
}) {
  const theme = useTheme();
  const summaryStats: { label: string; value: string; note?: string }[] = [
    { label: 'Days planned', value: String(report.days.length) },
    { label: 'Places', value: String(report.placeCount) },
    {
      label: 'Total distance',
      value: distanceLabel(report.distanceMeters, report.estimatedDistance),
      note: report.estimatedDistance && report.distanceMeters > 0 ? '~ straight-line estimate' : undefined,
    },
    { label: 'Travel time', value: durationLabel(report.travelMinutes) ?? '—' },
    { label: 'Activity time', value: durationLabel(report.activityMinutes) ?? '—' },
    {
      label: 'Estimated budget',
      value: report.budget ? money(report.budget.estimateMinor, report.budget.currency) : 'Not set',
    },
  ];

  return (
    <View style={tripStyles.stack}>
      <View style={styles.hero}>
        {report.coverImageUrl ? (
          <Image source={{ uri: report.coverImageUrl }} style={styles.heroImage} contentFit="cover" transition={180} />
        ) : null}
        <View style={styles.heroShade} />
        <View style={styles.heroShadeBottom} />
        <View style={styles.heroContent}>
          <View style={styles.heroTop}>
            <View style={[styles.eyebrowDot, { backgroundColor: theme.accent }]} />
            <ThemedText style={styles.heroEyebrow}>TRIP PLAN REPORT</ThemedText>
            <View style={styles.heroPdfPill}>
              <MaterialCommunityIcons name="file-pdf-box" size={13} color="#FFFFFF" />
              <ThemedText style={styles.heroPdfText}>PDF READY</ThemedText>
            </View>
          </View>
          <View style={styles.heroBottom}>
            <ThemedText style={styles.heroTitle} numberOfLines={2}>{report.title}</ThemedText>
            <ThemedText style={styles.heroMeta} numberOfLines={2}>
              {[report.destination, report.dateRangeLabel].filter(Boolean).join(' · ') || 'Dates open · Add trip details'}
            </ThemedText>
            {report.description ? (
              <ThemedText style={styles.heroDescription} numberOfLines={2}>{report.description}</ThemedText>
            ) : null}
            <View style={styles.heroChips}>
              <View style={styles.heroChip}><ThemedText style={styles.heroChipText}>{report.days.length} {report.days.length === 1 ? 'day' : 'days'}</ThemedText></View>
              <View style={styles.heroChip}><ThemedText style={styles.heroChipText}>{report.placeCount} {report.placeCount === 1 ? 'place' : 'places'}</ThemedText></View>
              {report.budget ? (
                <View style={styles.heroChip}>
                  <ThemedText style={styles.heroChipText}>{money(report.budget.estimateMinor, report.budget.currency)}</ThemedText>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </View>

      <View style={tripStyles.stack}>
        <PillButton
          label={exporting ? 'Creating PDF…' : 'Download PDF'}
          leadingIcon={<MaterialCommunityIcons name="download-outline" size={19} color={theme.onAccent} />}
          backgroundColor={theme.accent}
          loading={exporting}
          disabled={exporting || Boolean(busy) || !canPdf}
          onPress={onDownloadPdf}
          style={styles.fullButton}
        />
        {(canEdit || canShare) ? (
          <View style={styles.actionRow}>
            {canEdit && onGenerate ? (
              <PillButton compact variant="secondary" label="Generate itinerary" onPress={onGenerate} style={styles.actionButton} />
            ) : null}
            {canEdit && onAddActivity ? (
              <PillButton compact variant="secondary" label="Add activity" onPress={onAddActivity} style={styles.actionButton} />
            ) : null}
            {canShare && onPresentation ? (
              <PillButton compact variant="secondary" label="Share & publish" onPress={onPresentation} style={styles.actionButton} />
            ) : null}
          </View>
        ) : null}
        {!canPdf ? (
          <ThemedText type="small" themeColor="textSecondary">{UI_MESSAGES.BOARDS.PDF_REQUIRES_UPDATE}</ThemedText>
        ) : null}
        <TripError>{pdfError}</TripError>
      </View>

      {outdated ? (
        <TripPanel>
          <ThemedText type="small">The board changed after this schedule was saved. This report uses your latest board stops.</ThemedText>
          {canEdit && onRefreshPlan ? (
            <PillButton compact variant="secondary" label="Refresh plan" onPress={onRefreshPlan} />
          ) : null}
        </TripPanel>
      ) : null}

      <View style={styles.summaryCard}>
        <View style={styles.summaryHeader}>
          <View style={tripStyles.grow}>
            <ThemedText type="small" style={styles.summaryMuted}>Trip overview</ThemedText>
            <ThemedText style={styles.summaryTitle}>Plan at a glance</ThemedText>
          </View>
          <View style={styles.summaryBadge}>
            <MaterialCommunityIcons name="star-four-points-outline" size={14} color="#FFFFFF" />
            <ThemedText type="smallBold" style={styles.summaryStrong}>{report.days.length} {report.days.length === 1 ? 'day' : 'days'}</ThemedText>
          </View>
        </View>
        <View style={styles.statGrid}>
          {summaryStats.map((stat) => (
            <View key={stat.label} style={styles.statCell}>
              <ThemedText type="small" style={styles.summaryMuted}>{stat.label}</ThemedText>
              <ThemedText style={styles.summaryValue}>{stat.value}</ThemedText>
              {stat.note ? <ThemedText style={styles.summaryNote}>{stat.note}</ThemedText> : null}
            </View>
          ))}
        </View>
        {report.estimatedDistance && report.distanceMeters > 0 ? (
          <ThemedText style={styles.summaryNote}>~ marks straight-line distance where a road route is not available.</ThemedText>
        ) : null}
      </View>

      <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={styles.cardHeader}>
          <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Trip details</ThemedText>
        </View>
        {report.description ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.detailsDescription}>{report.description}</ThemedText>
        ) : null}
        <InfoRow icon="map-marker-outline" label="Destination" value={report.destination || 'Open destination'} />
        <InfoRow icon="calendar-outline" label="Dates" value={report.dateRangeLabel || 'Dates open'} />
        <InfoRow icon="account-outline" label="Curated by" value={report.ownerName} />
        <InfoRow
          icon="account-group-outline"
          label="Travelers"
          value={report.travelers.join(', ') || `${report.memberCount} ${report.memberCount === 1 ? 'member' : 'members'}`}
        />
        <InfoRow
          icon="map-outline"
          label="Places"
          value={`${report.placeCount} ${report.placeCount === 1 ? 'place' : 'places'} across ${report.days.length} ${report.days.length === 1 ? 'day' : 'days'}`}
        />
      </View>

      {member ? (
        budgetLoading ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Budget overview</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">Loading budget…</ThemedText>
          </View>
        ) : budgetError ? (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Budget overview</ThemedText>
            <TripError>{budgetError}</TripError>
            {onRetryBudget ? <PillButton compact variant="secondary" label="Retry budget" onPress={onRetryBudget} /> : null}
          </View>
        ) : report.budget ? (
          <BudgetOverview report={report} onOpenBudget={onOpenBudget} />
        ) : (
          <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Budget overview</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">No budget has been added to this trip yet.</ThemedText>
            {onOpenBudget ? <PillButton compact variant="secondary" label="Open budget" onPress={onOpenBudget} /> : null}
          </View>
        )
      ) : null}

      <View style={styles.daysHeader}>
        <View style={tripStyles.grow}>
          <ThemedText type="subtitle">Day by day</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {report.days.length} {report.days.length === 1 ? 'day' : 'days'} · {report.placeCount} {report.placeCount === 1 ? 'place' : 'places'}
          </ThemedText>
        </View>
      </View>

      {report.days.length === 0 ? (
        <TripPanel>
          <ThemedText type="small" themeColor="textSecondary">Add a trip day and places to build the plan report.</ThemedText>
        </TripPanel>
      ) : null}

      {report.days.map((day, index) => {
        const meta: { icon: ComponentProps<typeof MaterialCommunityIcons>['name']; label: string }[] = [];
        if (day.startTime) {
          meta.push({
            icon: 'clock-outline',
            label: clockLabel(day.startTime) + (day.endTime ? ' – ' + clockLabel(day.endTime) : ''),
          });
        }
        if (day.distanceMeters > 0) meta.push({ icon: 'navigation-outline', label: distanceLabel(day.distanceMeters, day.estimatedDistance) });
        if (day.travelMinutes > 0) meta.push({ icon: 'car-outline', label: durationLabel(day.travelMinutes) ?? '' });
        if (day.activityMinutes > 0) meta.push({ icon: 'timer-outline', label: durationLabel(day.activityMinutes) ?? '' });
        if (day.spendingMinor != null && day.spendingCurrency) {
          meta.push({ icon: 'wallet-outline', label: money(day.spendingMinor, day.spendingCurrency) + ' planned' });
        }
        return (
          <View key={day.id} style={[styles.dayCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <View style={[styles.dayHeader, { backgroundColor: dayTint(day.accent), borderBottomColor: dayBorder(day.accent) }]}>
              <View style={[styles.dayBadge, { backgroundColor: day.accent }]}>
                <ThemedText style={styles.dayBadgeText}>{index + 1}</ThemedText>
              </View>
              <View style={tripStyles.grow}>
                <ThemedText type="smallBold" numberOfLines={2}>{day.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {[day.dateLabel || 'Date open', `${day.stops.length} ${day.stops.length === 1 ? 'place' : 'places'}`].join(' · ')}
                </ThemedText>
              </View>
              {canEdit && onEditDay ? (
                <IconButton
                  icon="create-outline"
                  label={`Edit ${day.title}`}
                  size={34}
                  backgroundColor={theme.surfaceCard}
                  onPress={() => onEditDay(day.id)}
                />
              ) : null}
            </View>
            <View style={styles.dayBody}>
              {meta.length > 0 ? (
                <View style={styles.dayMetaRow}>
                  {meta.map((entry) => (
                    <View key={entry.label} style={[styles.metaPill, { backgroundColor: theme.backgroundElement }]}>
                      <MaterialCommunityIcons name={entry.icon} size={12} color={theme.textSecondary} />
                      <ThemedText type="small" themeColor="textSecondary">{entry.label}</ThemedText>
                    </View>
                  ))}
                </View>
              ) : null}
              {day.accommodation ? (
                <View style={styles.dayNoteRow}>
                  <MaterialCommunityIcons name="bed-outline" size={15} color={theme.textSecondary} />
                  <ThemedText type="small" style={tripStyles.grow}><ThemedText type="smallBold">Stay · </ThemedText>{day.accommodation}</ThemedText>
                </View>
              ) : null}
              {day.notes ? (
                <View style={styles.dayNoteRow}>
                  <MaterialCommunityIcons name="file-document-outline" size={15} color={theme.textSecondary} />
                  <ThemedText type="small" style={tripStyles.grow}>{day.notes}</ThemedText>
                </View>
              ) : null}
              {day.stops.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.emptyDay}>No places planned for this day yet.</ThemedText>
              ) : (
                <View style={styles.stopList}>
                  {day.stops.map((stop, stopIndex) => (
                    <View key={stop.id}>
                      <Pressable
                        disabled={!stop.itemId || !onStop}
                        accessibilityRole={stop.itemId && onStop ? 'button' : undefined}
                        accessibilityLabel={stop.title}
                        onPress={() => { if (stop.itemId && onStop) onStop(stop.itemId); }}
                        style={({ pressed }) => [styles.stopRow, pressed && styles.pressed]}
                      >
                        <View style={styles.stopTimeCol}>
                          <ThemedText type="smallBold" style={styles.stopTimeText}>{clockLabel(stop.startTime)}</ThemedText>
                          {stop.durationMinutes ? (
                            <ThemedText type="small" themeColor="textSecondary">{durationLabel(stop.durationMinutes)}</ThemedText>
                          ) : null}
                        </View>
                        <View style={[styles.stopCard, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}>
                          {stop.imageUrl ? (
                            <Image source={{ uri: stop.imageUrl }} style={styles.stopImage} contentFit="cover" recyclingKey={stop.id} />
                          ) : (
                            <View style={[styles.stopIcon, { backgroundColor: `${stop.iconColor}1A` }]}>
                              <MaterialCommunityIcons name={stop.icon} size={19} color={stop.iconColor} />
                            </View>
                          )}
                          <View style={tripStyles.grow}>
                            <ThemedText type="smallBold" numberOfLines={2}>{stop.title}</ThemedText>
                            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                              {[
                                kindLabel(stop.kind),
                                stop.city,
                                stop.category,
                                stop.costMinor != null ? money(stop.costMinor, report.currency) : null,
                              ].filter(Boolean).join(' · ')}
                            </ThemedText>
                            {stop.notes ? (
                              <ThemedText type="small" numberOfLines={3} style={styles.stopNotes}>{stop.notes}</ThemedText>
                            ) : null}
                          </View>
                          {stop.itemId && onStop ? (
                            <MaterialCommunityIcons name="chevron-right" size={18} color={theme.textSecondary} />
                          ) : null}
                        </View>
                      </Pressable>
                      {stop.legDistanceMeters != null ? (
                        <View style={styles.legRow}>
                          <View style={styles.legSpacer} />
                          <View style={[styles.legPill, { backgroundColor: theme.backgroundElement }]}>
                            <MaterialCommunityIcons name="navigation-outline" size={12} color={theme.textSecondary} />
                            <ThemedText type="small" themeColor="textSecondary">
                              {[
                                distanceLabel(stop.legDistanceMeters, stop.legEstimated),
                                stop.legDurationMinutes ? `${stop.legEstimated ? 'est. ' : ''}${durationLabel(stop.legDurationMinutes)}` : null,
                                stop.legEstimated ? 'straight-line estimate' : null,
                              ].filter(Boolean).join(' · ')}
                            </ThemedText>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        );
      })}

      {report.unscheduled.length > 0 ? (
        <View style={[styles.card, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
          <View style={styles.cardHeader}>
            <ThemedText style={[styles.cardTitle, { color: theme.text }]}>Unscheduled places</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{report.unscheduled.length}</ThemedText>
          </View>
          {report.unscheduled.map((place, index) => (
            <View
              key={place.title + index}
              style={[styles.unscheduledRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.borderSubtle }]}
            >
              <View style={[styles.stopIcon, { backgroundColor: `${place.iconColor}1A` }]}>
                <MaterialCommunityIcons name={place.icon} size={17} color={place.iconColor} />
              </View>
              <View style={tripStyles.grow}>
                <ThemedText type="smallBold">{place.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {[place.city, place.category].filter(Boolean).join(' · ') || 'Place'}
                </ThemedText>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <ThemedText type="small" themeColor="textSecondary" style={styles.footerNote}>
        PDF includes the Outscout watermark · Distances with ~ are straight-line estimates.
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 238,
    borderRadius: Radius.xl,
    overflow: 'hidden',
    backgroundColor: '#17181A',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  heroImage: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.82 },
  heroShade: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(10,10,12,0.28)' },
  heroShadeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '76%', backgroundColor: 'rgba(10,10,12,0.78)' },
  heroContent: { flex: 1, padding: Spacing.three, justifyContent: 'space-between' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrowDot: { width: 6, height: 6, borderRadius: 3 },
  heroEyebrow: { color: '#FFFFFF', fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 1.4 },
  heroPdfPill: {
    marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: Radius.full, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.24)',
  },
  heroPdfText: { color: '#FFFFFF', fontSize: 9, lineHeight: 12, fontWeight: '800', letterSpacing: 0.8 },
  heroBottom: { gap: 4 },
  heroTitle: { color: '#FFFFFF', fontSize: 28, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6 },
  heroMeta: { color: '#ECEEF2', fontSize: 12, lineHeight: 17, fontWeight: '600' },
  heroDescription: { color: '#C7CBD2', fontSize: 12, lineHeight: 17, fontWeight: '500', marginTop: 2 },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  heroChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.full, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  heroChipText: { color: '#FFFFFF', fontSize: 11, lineHeight: 14, fontWeight: '700' },
  fullButton: { width: '100%' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actionButton: { flexGrow: 1 },
  summaryCard: { backgroundColor: '#17181A', borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.three, ...Shadows.card },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  summaryMuted: { color: '#A7ACB6' },
  summaryTitle: { color: '#FFFFFF', fontSize: 19, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3, marginTop: 2 },
  summaryBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: Radius.full, backgroundColor: 'rgba(255,255,255,0.10)',
  },
  summaryStrong: { color: '#FFFFFF' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  statCell: { width: '50%', gap: 2, paddingRight: Spacing.two },
  summaryValue: { color: '#FFFFFF', fontSize: 18, lineHeight: 23, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.2 },
  summaryNote: { color: '#8F95A0', fontSize: 11, lineHeight: 15, fontWeight: '500' },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.two },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  cardTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  detailsDescription: { lineHeight: 19 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, paddingVertical: 3 },
  infoIcon: { width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  budgetTotalRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  budgetTotal: { fontSize: 27, lineHeight: 33, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'], marginVertical: 2 },
  remainingPill: { borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 6, marginTop: 2 },
  progressWrap: { gap: Spacing.two },
  progressTrack: { height: 7, borderRadius: Radius.full, overflow: 'hidden', flexDirection: 'row' },
  progressFill: { height: '100%' },
  progressPlanned: { opacity: 0.42 },
  progressLegend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  budgetPlainRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  categoryList: { gap: Spacing.two, marginTop: 2 },
  categoryRow: { gap: 5 },
  categoryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  categoryTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  categoryFill: { height: '100%', borderRadius: 3 },
  daysHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: Spacing.one },
  dayCard: { borderWidth: 1, borderRadius: Radius.xl, overflow: 'hidden' },
  dayHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderBottomWidth: 1 },
  dayBadge: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dayBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  dayBody: { padding: Spacing.three, gap: Spacing.two },
  dayMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.full },
  dayNoteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  stopList: { gap: 0, marginTop: 2 },
  stopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, paddingVertical: 4 },
  stopTimeCol: { width: 66, paddingTop: 10, gap: 1 },
  stopTimeText: { fontVariant: ['tabular-nums'] },
  stopCard: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, padding: Spacing.two },
  stopImage: { width: 50, height: 48, borderRadius: Radius.md },
  stopIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  stopNotes: { marginTop: 2, lineHeight: 17 },
  legRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingBottom: 4 },
  legSpacer: { width: 66 },
  legPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.full, flexShrink: 1 },
  emptyDay: { paddingVertical: Spacing.two },
  unscheduledRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
  footerNote: { textAlign: 'center', paddingVertical: Spacing.two },
  pressed: { opacity: 0.72 },
});
