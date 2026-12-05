import type { ExpenseInput, TripBudget, TripBudgetDetail, TripExpense } from './trip-budget';
import type { ItineraryDocument, ItineraryEntryEdit, ItineraryGeneration, ItineraryPlan, ItineraryPresentation, ItineraryShareOptions } from './trip-itinerary';

/** The two apps supply their own authenticated transport and refresh behavior. */
export function createTravelWorkspaceClient(request: <T>(path: string, init?: RequestInit) => Promise<T>) {
  const trip = (id: string) => '/boards/' + encodeURIComponent(id);
  const write = <T>(path: string, method: string, data?: object) =>
    request<T>(path, { method, body: data ? JSON.stringify(data) : undefined });
  return {
    itinerary: (id: string) => request<ItineraryDocument>(trip(id) + '/itinerary'),
    presentation: (id: string) => request<ItineraryPresentation>(trip(id) + '/presentation'),
    preview: (id: string, data: ItineraryGeneration) => write<ItineraryPlan>(trip(id) + '/itinerary/preview', 'POST', data),
    generate: (id: string, data: ItineraryGeneration) => write<ItineraryDocument>(trip(id) + '/itinerary', 'PUT', data),
    editItinerary: (id: string, data: { revision: number; entry?: ItineraryEntryEdit; removeId?: string }) =>
      write<ItineraryDocument>(trip(id) + '/itinerary', 'PATCH', data),
    publication: (id: string) => request<{ publishedAt: string | null }>(trip(id) + '/itinerary/share'),
    publish: (id: string, data: ItineraryShareOptions) => write<{ token: string }>(trip(id) + '/itinerary/share', 'POST', data),
    revoke: (id: string) => write<{ revoked: boolean }>(trip(id) + '/itinerary/share', 'DELETE'),
    budget: (id: string) => request<TripBudgetDetail>(trip(id) + '/budget'),
    configureBudget: (id: string, data: TripBudget) => write<TripBudgetDetail>(trip(id) + '/budget', 'PUT', data),
    expense: (id: string, data: ExpenseInput, expenseId?: string) => write<TripExpense>(
      trip(id) + '/budget/expenses' + (expenseId ? '/' + encodeURIComponent(expenseId) : ''),
      expenseId ? 'PATCH' : 'POST', data,
    ),
    removeExpense: (id: string, expenseId: string) =>
      write<{ deleted: boolean }>(trip(id) + '/budget/expenses/' + encodeURIComponent(expenseId), 'DELETE'),
  };
}
