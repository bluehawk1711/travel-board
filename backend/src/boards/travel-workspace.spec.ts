import {
  convertExpense,
  equalExpenseShares,
  budgetTotals,
} from '../../../shared/trip-budget';
import type { TripBudget, TripExpense } from '../../../shared/trip-budget';
import {
  DEFAULT_ITINERARY_SETTINGS,
  generateTripItinerary,
} from '../../../shared/trip-itinerary';
import type { ScheduleDay, ScheduleStop } from '../../../shared/trip-itinerary';
import {
  arrangeTravelBoard,
  insertVisit,
  visitConnections,
  visitingOrder,
} from '../../../shared/travel-workspace';
import { tripDateAt } from '../../../shared/trip';

describe('travel workspace rules', () => {
  const instance = (id: string, position: number) => ({
    id,
    placeId: 'same-place',
    type: 'PLACE',
    position,
    canvasX: 17,
  });

  it('derives sequence from visit instances, even for revisits, and ignores canvas position and unscheduled places', () => {
    const earlier = instance('second', 0);
    const later = instance('first', 1);
    const days = [
      { id: 'day-2', position: 1, items: [instance('third', 0)] },
      { id: 'day-1', position: 0, items: [later, earlier] },
      {
        id: 'pending',
        position: 2,
        isUnscheduled: true,
        items: [instance('fourth', 0)],
      },
    ];
    expect(
      visitingOrder(days).map(({ item, number }) => [item.id, number]),
    ).toEqual([
      ['second', 1],
      ['first', 2],
      ['third', 3],
    ]);
    expect(
      visitConnections(days).map(({ id, crossDay }) => [id, crossDay]),
    ).toEqual([
      ['second:first', false],
      ['first:third', true],
    ]);
    expect(insertVisit([earlier, later], later, earlier.id)).toEqual([
      { ...later, position: 0 },
      { ...earlier, position: 1 },
    ]);
    expect(arrangeTravelBoard(days, 'day-grouped')).toHaveLength(4);
    expect(later).toMatchObject({ position: 1, canvasX: 17 });
  });

  it('uses trip-local dates across a daylight-saving transition', () => {
    expect(tripDateAt('2030-03-09', 2)).toBe('2030-03-11');
    expect(tripDateAt(null, 2)).toBeNull();
  });

  const stop = (
    id: string,
    visit: ScheduleStop['visit'] = null,
    startTime: string | null = null,
  ): ScheduleStop => ({
    id,
    visit,
    startTime,
    title: id,
    imageUrl: null,
  });
  const day = (id: string, stops: ScheduleStop[]): ScheduleDay => ({
    id,
    stops,
    title: id,
    date: '2030-02-16',
    notes: 'Meet at the lobby',
    accommodation: 'Old city hotel',
    activities: [],
    spendingMinor: 4200,
  });

  it('preserves locked arrival times and reports collisions, opening hours and unavailable travel time', () => {
    const days = [
      day('first', [
        stop('Fort', {
          durationMinutes: 120,
          openingHours: 'Mo-Su 08:00-17:00',
        }),
        stop(
          'Museum',
          {
            durationMinutes: 60,
            openingHours: 'Mo-Fr 10:00-12:00',
            arrivalLocked: true,
          },
          '09:30',
        ),
        stop('Market', { durationMinutes: 300 }),
      ]),
    ];
    const settings = { ...DEFAULT_ITINERARY_SETTINGS, endTime: '15:00' };
    const plan = generateTripItinerary(days, [], settings, {
      'Fort:Museum': 20,
    });
    expect(
      plan.days[0].entries.find(({ id }) => id === 'Museum'),
    ).toMatchObject({ startTime: '09:30', locked: true });
    expect(
      plan.days[0].entries.some(
        ({ kind, durationMinutes }) =>
          kind === 'travel' && durationMinutes === 20,
      ),
    ).toBe(true);
    expect(plan.warnings.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'time-conflict',
        'outside-hours',
        'travel-unconfirmed',
        'overbooked',
      ]),
    );
    expect(plan.days[0]).toMatchObject({
      accommodation: 'Old city hotel',
      notes: 'Meet at the lobby',
      spendingMinor: 4200,
    });
    expect(
      generateTripItinerary(days, [], settings, { 'Fort:Museum': 20 }),
    ).toEqual(plan);
  });

  it('assigns only stops with room and keeps extra stops visible as unscheduled', () => {
    const plan = generateTripItinerary(
      [day('first', [])],
      [
        stop('Fort', { durationMinutes: 30 }),
        stop('Long tour', { durationMinutes: 180 }),
      ],
      {
        ...DEFAULT_ITINERARY_SETTINGS,
        endTime: '10:00',
        scheduleUnassigned: true,
      },
    );
    expect(plan.days[0].entries).toHaveLength(1);
    expect(plan.unscheduled).toEqual([{ id: 'Long tour', title: 'Long tour' }]);
  });

  const budget: TripBudget = {
    currency: 'INR',
    limitMinor: 2000,
    dailyLimitMinor: null,
    categoryLimits: [],
    travelerCount: 2,
  };
  const expense: TripExpense = {
    boardId: 'trip',
    id: 'expense',
    status: 'planned',
    title: 'Taxi',
    category: 'Transportation',
    amountMinor: 1001,
    baseAmountMinor: 1001,
    currency: 'INR',
    exchangeRate: null,
    convertedAt: null,
    date: '2030-02-16',
    sectionId: null,
    itemId: null,
    paidBy: 'a',
    shares: equalExpenseShares(1001, ['b', 'a']),
    notes: null,
    createdBy: 'a',
    createdAt: '',
    updatedAt: '',
  };

  it('converts exactly across currency minor units and carries the remainder into the split', () => {
    expect(convertExpense(500, 'JPY', 'INR', '0.555555')).toBe(27778);
    expect(convertExpense(1, 'USD', 'INR')).toBeNull();
    expect(expense.shares).toEqual([
      { userId: 'a', amountMinor: 501 },
      { userId: 'b', amountMinor: 500 },
    ]);
  });

  it('classifies a planned expense becoming actual once and settles only paid expenses', () => {
    expect(budgetTotals(budget, [expense], 2, 2)).toMatchObject({
      actual: 0,
      planned: 1001,
      remaining: 2000,
      uncommitted: 999,
      settlements: [],
    });
    expect(
      budgetTotals(budget, [{ ...expense, status: 'actual' }], 2, 2),
    ).toMatchObject({
      actual: 1001,
      planned: 0,
      remaining: 999,
      uncommitted: 999,
      settlements: [{ from: 'b', to: 'a', amountMinor: 500 }],
    });
  });
});
