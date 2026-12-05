"use client";

import { useEffect, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CircleDollarSign, WalletCards } from "lucide-react";
import { ArrowUpRight, Plus } from "@/components/ui/brand-icons";
import {
  convertExpense, EXPENSE_CATEGORIES, formatMinor, isDestination, minorInput, parseMinor,
  TRIP_CURRENCIES, type ExpenseInput, type TripBudget, type TripBudgetDetail, type TripExpense,
} from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { BoardDetail } from "@/lib/board-types";
import { workspaceApi } from "@/lib/boards";
import { queryKeys } from "@/lib/queries";
import { DayOptions } from "./destinations";
import { WorkspaceEmpty, WorkspaceLoading, WorkspaceSelect, actionClass, formatWorkspaceDate, panelClass } from "./workspace-ui";

function BudgetAmount({ amount, currency }: { amount: number; currency: string }) {
  const shown = useMotionValue(amount);
  const reduced = useReducedMotion();
  const display = useTransform(shown, (value) => formatMinor(Math.round(value), currency));
  useEffect(() => {
    if (reduced) { shown.jump(amount); return; }
    const animation = animate(shown, amount, { duration: 0.32, ease: "easeOut" });
    return () => animation.stop();
  }, [amount, reduced, shown]);
  return <><span className="sr-only">{formatMinor(amount, currency)}</span><motion.span aria-hidden="true">{display}</motion.span></>;
}

function categoryOptions(data: TripBudgetDetail) {
  return [...new Set([...EXPENSE_CATEGORIES, ...data.expenses.map(({ category }) => category), ...data.settings.categoryLimits.map(({ category }) => category)])];
}

function BudgetSettings({ data, onClose, onSave, error, busy }: {
  data: TripBudgetDetail; busy: boolean; error?: string; onClose: () => void; onSave: (config: TripBudget) => void;
}) {
  const [currency, setCurrency] = useState(data.settings.currency);
  const [categoryNames, setCategoryNames] = useState(() => categoryOptions(data));
  const [category, setCategory] = useState("");
  const [validation, setValidation] = useState("");
  const original = data.settings;
  function optionalAmount(form: FormData, key: string) {
    const raw = String(form.get(key) ?? "").trim();
    if (!raw) return null;
    const minor = parseMinor(raw, currency);
    if (minor === null) throw new Error("Enter a valid amount in " + currency + ".");
    return minor;
  }
  return <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg"><SheetHeader><SheetTitle>Budget settings</SheetTitle><SheetDescription>Choose a base currency and spending limits.</SheetDescription></SheetHeader>
      <form className="grid gap-3 px-4 pb-5" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        try {
          const categoryLimits = categoryNames.flatMap((category, index) => {
            const amountMinor = optionalAmount(form, "category:" + index);
            return amountMinor === null ? [] : [{ category, amountMinor }];
          });
          setValidation("");
          onSave({
            currency, limitMinor: optionalAmount(form, "limit"), dailyLimitMinor: optionalAmount(form, "daily"),
            travelerCount: form.get("travelers") ? Number(form.get("travelers")) : null, categoryLimits,
          });
        } catch (failure) { setValidation((failure as Error).message); }
      }}>
        <label className="grid gap-1 text-sm">Base currency<WorkspaceSelect value={currency} onChange={(event) => setCurrency(event.target.value)} disabled={data.expenses.length > 0}>
          {TRIP_CURRENCIES.map((code) => <option key={code}>{code}</option>)}</WorkspaceSelect></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm">Trip budget<Input name="limit" inputMode="decimal" defaultValue={original.limitMinor == null ? "" : minorInput(original.limitMinor, original.currency)} /></label>
          <label className="grid gap-1 text-sm">Daily budget<Input name="daily" inputMode="decimal" defaultValue={original.dailyLimitMinor == null ? "" : minorInput(original.dailyLimitMinor, original.currency)} /></label>
        </div>
        <label className="grid gap-1 text-sm">Participating travelers<Input type="number" name="travelers" min={1} max={100} defaultValue={original.travelerCount ?? ""} placeholder={String(data.travelers.length)} /></label>
        <fieldset className="space-y-2 rounded-xl border px-3 pb-3">
          <legend className="px-1.5 text-sm font-semibold">Category limits</legend>
          {categoryNames.map((name, index) => {
            const amount = original.categoryLimits.find(({ category }) => category === name)?.amountMinor;
            return <label key={name} className="flex items-center justify-between gap-2 text-sm">{name}<Input aria-label={name + " limit"} name={"category:" + index} className="w-24" inputMode="decimal"
              defaultValue={amount == null ? "" : minorInput(amount, original.currency)} /></label>;
          })}
          <div className="flex gap-2"><Input aria-label="Custom category" value={category} onChange={(event) => setCategory(event.target.value)} maxLength={80} />
            <Button type="button" size="sm" variant="outline" disabled={!category.trim() || categoryNames.length >= 40}
              onClick={() => { if (!categoryNames.some((value) => value.toLowerCase() === category.trim().toLowerCase())) setCategoryNames([...categoryNames, category.trim()]); setCategory(""); }}>Add category</Button>
          </div>
        </fieldset>
        {(validation || error) && <p role="alert" className="text-sm text-destructive">{validation || error}</p>}
        <Button type="submit" className={actionClass} disabled={busy}>{busy ? "Saving…" : "Save budget"}</Button>
      </form>
    </SheetContent>
  </Sheet>;
}

function ExpenseSheet({ board, data, expense, editable, onClose, onSave, onDelete, error, busy }: {
  board: BoardDetail; data: TripBudgetDetail; expense?: TripExpense; editable: boolean; busy: boolean; error?: string;
  onClose: () => void; onSave: (value: ExpenseInput) => void; onDelete: () => void;
}) {
  const base = data.settings.currency;
  const [currency, setCurrency] = useState(expense?.currency ?? base);
  const [amount, setAmount] = useState(expense ? minorInput(expense.amountMinor, expense.currency) : "");
  const [exchangeRate, setRate] = useState(expense?.exchangeRate ?? "");
  const [sectionId, setSection] = useState(expense?.sectionId ?? "");
  const [participants, setParticipants] = useState(() => new Set(expense?.shares.map(({ userId }) => userId) ?? []));
  const [custom, setCustom] = useState(Boolean(expense && expense.shares.length > 1));
  const [customAmounts, setCustomAmounts] = useState(() => Object.fromEntries(expense?.shares.map(({ userId, amountMinor }) => [userId, minorInput(amountMinor, base)]) ?? []));
  const [showRemove, setShowRemove] = useState(false);
  const [validation, setValidation] = useState("");
  const [category, setCategory] = useState(expense?.category ?? "Miscellaneous");
  const catalog = categoryOptions(data);
  const amountMinor = parseMinor(amount, currency);
  const baseAmount = amountMinor === null ? null : convertExpense(amountMinor, currency, base, exchangeRate);
  const items = board.sections.filter((section) => !sectionId || section.id === sectionId)
    .flatMap((section) => section.items.filter(isDestination));
  return <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
      <SheetHeader><SheetTitle>{expense ? "Expense details" : "Add expense"}</SheetTitle><SheetDescription>{board.title} · {base}</SheetDescription></SheetHeader>
      <form className="grid gap-3 px-4 pb-5" onSubmit={(event) => {
        event.preventDefault();
        if (!editable || busy) return;
        const form = new FormData(event.currentTarget);
        const title = String(form.get("title")).trim();
        const selectedCategory = category === "__custom" ? String(form.get("custom-category")).trim() : category;
        if (!title || !selectedCategory || !amountMinor || !baseAmount) {
          setValidation("Enter a title, category and a positive amount. Foreign currencies need a valid exchange rate.");
          return;
        }
        const ids = [...participants];
        const shares = ids.map((userId) => ({ userId, amountMinor: parseMinor(customAmounts[userId] ?? "", base) }));
        if (custom && (!shares.length || shares.some((share) => share.amountMinor === null) ||
          shares.reduce((sum, share) => sum + (share.amountMinor ?? 0), 0) !== baseAmount)) {
          setValidation("Custom shares must add up to " + formatMinor(baseAmount, base) + ".");
          return;
        }
        setValidation("");
        onSave({
          title, amountMinor, currency, exchangeRate: currency !== base ? exchangeRate : null,
          category: selectedCategory, date: String(form.get("date")),
          sectionId: sectionId || null, itemId: String(form.get("place") || "") || null,
          paidBy: String(form.get("payer")) || null, status: form.get("status") === "actual" ? "actual" : "planned",
          notes: String(form.get("notes")).trim() || null, expectedUpdatedAt: expense?.updatedAt,
          ...(custom ? { shares: shares.map((share) => ({ userId: share.userId, amountMinor: share.amountMinor! })) }
            : ids.length ? { participantIds: ids } : {}),
        });
      }}>
        <fieldset disabled={!editable || busy} className="grid gap-3">
          <label className="grid gap-1 text-sm">Title<Input name="title" defaultValue={expense?.title} required maxLength={160} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">Amount<Input inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
            <label className="grid gap-1 text-sm">Currency<WorkspaceSelect value={currency} onChange={(event) => setCurrency(event.target.value)}>{TRIP_CURRENCIES.map((code) => <option key={code}>{code}</option>)}</WorkspaceSelect></label>
          </div>
          {currency !== base && <label className="grid gap-1 text-sm">Exchange rate ({base} per {currency})
            <Input inputMode="decimal" value={exchangeRate} onChange={(event) => setRate(event.target.value)} required />
            {baseAmount != null && <span className="text-xs text-muted-foreground">{formatMinor(baseAmount, base)} in trip currency</span>}
          </label>}
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">Type<WorkspaceSelect name="status" defaultValue={expense?.status ?? "planned"}><option value="planned">Planned</option><option value="actual">Actual</option></WorkspaceSelect></label>
            <label className="grid gap-1 text-sm">Date<Input type="date" name="date" required defaultValue={expense?.date ?? board.startDate ?? new Date().toISOString().slice(0, 10)} /></label>
          </div>
          <label className="grid gap-1 text-sm">Category<WorkspaceSelect value={category} onChange={(event) => setCategory(event.target.value)}>
            {catalog.map((name) => <option key={name}>{name}</option>)}<option value="__custom">Custom category…</option>
          </WorkspaceSelect></label>
          {category === "__custom" && <Input aria-label="New category name" name="custom-category" required maxLength={80} />}
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">Trip day<WorkspaceSelect value={sectionId} onChange={(event) => setSection(event.target.value)}><DayOptions board={board} /></WorkspaceSelect></label>
            <label className="grid gap-1 text-sm">Destination<WorkspaceSelect name="place" defaultValue={expense?.itemId ?? ""} key={sectionId}>
              <option value="">None</option>{items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </WorkspaceSelect></label>
          </div>
          <label className="grid gap-1 text-sm">Paid by<WorkspaceSelect name="payer" defaultValue={expense?.paidBy ?? ""}>
            <option value="">Me for an actual expense</option>{data.travelers.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
          </WorkspaceSelect></label>
          <fieldset className="space-y-2 rounded-xl border px-3 pb-3">
            <legend className="px-1.5 text-sm font-semibold">Split with travelers</legend>
            <WorkspaceSelect aria-label="Split type" value={custom ? "custom" : "equal"} onChange={(event) => setCustom(event.target.value === "custom")}>
              <option value="equal">Equal split</option><option value="custom">Custom amounts ({base})</option>
            </WorkspaceSelect>
            {data.travelers.map((user) => <div className="flex items-center gap-2" key={user.id}>
              <label className="flex min-h-8 flex-1 items-center gap-2 text-sm"><input type="checkbox" className="accent-[#386951]" checked={participants.has(user.id)} onChange={(event) => {
                const selected = new Set(participants);
                if (event.target.checked) selected.add(user.id); else selected.delete(user.id);
                setParticipants(selected);
              }} />{user.name}</label>
              {custom && participants.has(user.id) && <Input aria-label={"Share for " + user.name} inputMode="decimal" className="w-24"
                value={customAmounts[user.id] ?? ""} onChange={(event) => setCustomAmounts({ ...customAmounts, [user.id]: event.target.value })} />}
            </div>)}
          </fieldset>
          <label className="grid gap-1 text-sm">Notes<Textarea name="notes" defaultValue={expense?.notes ?? ""} maxLength={1000} rows={3} /></label>
        </fieldset>
        {(validation || error) && <p role="alert" className="text-sm text-destructive">{validation || error}</p>}
        {showRemove && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2 text-sm"><span>Delete this expense?</span>
          <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={onDelete}>Delete expense</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setShowRemove(false)}>Cancel</Button></div>}
        {editable && <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background py-3">
          {expense && <Button type="button" variant="ghost" className="text-destructive" onClick={() => setShowRemove(true)} disabled={busy}>Delete</Button>}
          <Button type="submit" className={actionClass} disabled={busy}>{busy ? "Saving…" : "Save expense"}</Button>
        </div>}
      </form>
    </SheetContent>
  </Sheet>;
}

export default function BudgetWorkspace({ board }: { board: BoardDetail }) {
  const editable = board.role === "OWNER" || board.role === "EDITOR";
  const client = useQueryClient();
  const key = queryKeys.boardBudget(board.id);
  const query = useQuery({ queryKey: key, queryFn: () => workspaceApi.budget(board.id), enabled: Boolean(board.role) });
  const [section, setSection] = useState<"settings" | "expense">();
  const [selected, selectExpense] = useState<TripExpense>();
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const [date, setDate] = useState("");
  function finish() {
    setSection(undefined);
    void client.invalidateQueries({ queryKey: key });
    void client.invalidateQueries({ queryKey: queryKeys.boardItinerary(board.id) });
  }
  const configure = useMutation({ mutationFn: (value: TripBudget) => workspaceApi.configureBudget(board.id, value), onSuccess: (value) => {
    client.setQueryData(key, value);
    setSection(undefined);
    void client.invalidateQueries({ queryKey: queryKeys.boardItinerary(board.id) });
  } });
  const expense = useMutation({ mutationFn: (value: ExpenseInput) => workspaceApi.expense(board.id, value, selected?.id), onSuccess: finish });
  const removal = useMutation({ mutationFn: (id: string) => workspaceApi.removeExpense(board.id, id), onSuccess: finish });
  function openExpense(item?: TripExpense) { expense.reset(); removal.reset(); selectExpense(item); setSection("expense"); }
  if (!board.role) return <WorkspaceEmpty icon={<WalletCards />} title="Budget is private">Trip members can see planned and actual expenses.</WorkspaceEmpty>;
  const data = query.data;
  if (!data) return query.isError
    ? <WorkspaceEmpty icon={<WalletCards />} title="Could not load the trip budget" action={<Button variant="outline" onClick={() => void query.refetch()}>Retry</Button>} />
    : <WorkspaceLoading label="Loading the trip budget" />;
  const { settings, summary } = data;
  const money = (value: number) => formatMinor(value, settings.currency);
  const name = (id: string) => data.travelers.find((user) => user.id === id)?.name ?? "Former traveler";
  const visible = data.expenses.filter((item) => (!filter || item.category === filter) && (!status || item.status === status) && (!date || item.date === date));
  const maximumDaily = Math.max(1, ...summary.daily.map(({ actual, planned }) => actual + planned));
  const maximumCategory = Math.max(1, ...summary.categories.map(({ actual, planned }) => actual + planned));
  const categories = categoryOptions(data).filter((category) => summary.categories.some((row) => row.category === category) || settings.categoryLimits.some((row) => row.category === category));
  return (
    <section className="space-y-4" aria-label="Budget workspace">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold tracking-tight">Trip budget</h2><p className="text-sm text-muted-foreground">Spending and shared expenses · {settings.currency}</p></div>
        {editable && <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => { configure.reset(); setSection("settings"); }}>Budget settings</Button>
          <Button className={actionClass} onClick={() => openExpense()}><Plus /> Add expense</Button>
        </div>}
      </header>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="rounded-3xl bg-[radial-gradient(ellipse_at_top_right,#345c43,#1a3a2c_62%)] p-5 text-white sm:p-6">
          <div className="flex items-center justify-between text-sm text-white/85"><span>{summary.remaining === null ? "Estimated trip cost" : "Remaining budget"}</span><WalletCards className="size-5" /></div>
          <p className="mt-3 break-words font-mono text-3xl font-semibold tabular-nums sm:text-4xl"><BudgetAmount amount={summary.remaining ?? summary.estimate} currency={settings.currency} /></p>
          {summary.utilization !== null && <div className="mt-4">
            <div role="progressbar" aria-label="Budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, summary.utilization)} className="h-1.5 overflow-hidden rounded-full bg-white/25">
              <div className="h-full rounded-full bg-[#b7f633] transition-[width] motion-reduce:transition-none" style={{ width: Math.min(100, summary.utilization) + "%" }} />
            </div>
            <p className="mt-2 text-xs text-white/85">{summary.utilization}% spent of {money(settings.limitMinor ?? 0)}</p>
          </div>}
          <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-white/20 pt-4 text-sm sm:grid-cols-3">
            <div><dt className="text-white/75">Actual</dt><dd className="font-semibold break-words">{money(summary.actual)}</dd></div>
            <div><dt className="text-white/75">Planned</dt><dd className="font-semibold break-words">{money(summary.planned)}</dd></div>
            <div><dt className="text-white/75">Per traveler</dt><dd className="font-semibold break-words">{money(summary.perPerson)}</dd></div>
            <div><dt className="text-white/75">Estimated total</dt><dd className="font-semibold break-words">{money(summary.estimate)}</dd></div>
            <div><dt className="text-white/75">Average per day</dt><dd className="font-semibold break-words">{money(summary.averageDaily)}</dd></div>
            <div><dt className="text-white/75">{summary.uncommitted === null ? "Daily limit" : "After planned spend"}</dt><dd className="font-semibold break-words">{summary.uncommitted === null ? settings.dailyLimitMinor === null ? "—" : money(settings.dailyLimitMinor) : money(summary.uncommitted)}</dd></div>
          </dl>
        </div>
        <div className={panelClass + " p-4 sm:p-5"}>
          <h3 className="font-semibold">Daily spending</h3>
          <p className="mt-1 text-xs text-muted-foreground">Actual and planned · {settings.currency}</p>
          {summary.daily.length ? <ul className="mt-4 max-h-52 space-y-3 overflow-auto">
            {summary.daily.map((day) => <li className="grid grid-cols-[5.2rem_minmax(2rem,1fr)_auto] items-center gap-2 text-xs" key={day.date}>
              <span>{formatWorkspaceDate(day.date, { month: "short", day: "numeric" })}</span>
              <span className="flex h-2 overflow-hidden rounded-full bg-muted" aria-label={money(day.actual) + " actual, " + money(day.planned) + " planned"}>
                <span className="bg-[#386951] dark:bg-[#a5bb9e]" style={{ width: day.actual / maximumDaily * 100 + "%" }} />
                <span className="bg-[#aaba79] dark:bg-[#566d40]" style={{ width: day.planned / maximumDaily * 100 + "%" }} />
              </span><span className="tabular-nums">{money(day.actual + day.planned)}</span>
            </li>)}
          </ul> : <WorkspaceEmpty icon={<CalendarDays />} title="No spending recorded" />}
        </div>
      </div>
      {categories.length > 0 && <div className={panelClass + " space-y-3 p-4 sm:p-5"}><h3 className="font-semibold">By category</h3>
        <ul className="grid gap-x-5 gap-y-2 sm:grid-cols-2">{categories.map((category) => {
          const actual = summary.categories.find((row) => row.category === category)?.actual ?? 0;
          const planned = summary.categories.find((row) => row.category === category)?.planned ?? 0;
          const limit = settings.categoryLimits.find((row) => row.category === category)?.amountMinor;
          const scale = Math.max(maximumCategory, limit ?? 0);
          return <li key={category} className="space-y-2 border-b py-2 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{category}</span><span className="text-right text-xs text-muted-foreground">{money(actual)} spent · {limit === undefined ? money(planned) + " planned" : money(limit) + " limit"}</span></div>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <span className="bg-[#386951] transition-[width] motion-reduce:transition-none dark:bg-[#a5bb9e]" style={{ width: actual / scale * 100 + "%" }} />
              <span className="bg-[#aaba79] transition-[width] motion-reduce:transition-none dark:bg-[#566d40]" style={{ width: planned / scale * 100 + "%" }} />
            </div>
          </li>;
        })}</ul>
      </div>}
      <div className={panelClass + " overflow-hidden"}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><h3 className="font-semibold">Expenses</h3>
          <div className="flex flex-wrap gap-2">
            <WorkspaceSelect aria-label="Expense category" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">All categories</option>{categoryOptions(data).map((category) => <option key={category}>{category}</option>)}</WorkspaceSelect>
            <div aria-label="Expense status" className="inline-flex gap-0.5 rounded-xl bg-muted p-1">
              {([["", "All"], ["planned", "Planned"], ["actual", "Actual"]] as const).map(([value, label]) => <Button key={value} type="button" size="sm"
                variant={status === value ? "secondary" : "ghost"} className="h-8 rounded-lg px-2.5" aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</Button>)}
            </div>
            <Input aria-label="Expense date" className="w-auto" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
        </header>
        {visible.length ? <ul>{visible.map((item) => <li key={item.id} className="border-b last:border-0">
          <Button variant="ghost" onClick={() => openExpense(item)} className="h-auto min-h-16 w-full justify-between rounded-none px-4 text-left">
            <span className="min-w-0"><span className="block truncate">{item.title}</span><span className="block truncate text-xs font-normal text-muted-foreground">{item.category} · {item.status} · {formatWorkspaceDate(item.date)}</span></span>
            <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums">{money(item.baseAmountMinor)} <ArrowUpRight /></span>
          </Button>
        </li>)}</ul> : <WorkspaceEmpty icon={<CircleDollarSign />} title={data.expenses.length ? "No matching expenses" : "No expenses yet"} />}
      </div>
      {summary.balances.length > 0 && <div className={panelClass + " space-y-3 p-4 sm:p-5"}><h3 className="font-semibold">Shared expenses</h3>
        <ul className="space-y-2 text-sm">{summary.balances.map((row) => <li key={row.id} className="flex flex-wrap justify-between gap-2 border-b pb-2">
          <strong>{name(row.id)}</strong><span className="text-xs text-muted-foreground">Paid {money(row.paid)} · Share {money(row.owed)} · Balance {money(row.balance)}</span>
        </li>)}</ul>
        {summary.settlements.length > 0 && <div><h4 className="text-sm font-semibold">Suggested reimbursements</h4>
          <ul className="mt-2 space-y-1 text-sm">{summary.settlements.map((row) => <li key={row.from + ":" + row.to}>{name(row.from)} owes {name(row.to)} {money(row.amountMinor)}</li>)}</ul>
        </div>}
      </div>}
      {section === "settings" && <BudgetSettings data={data} onClose={() => setSection(undefined)} onSave={(value) => configure.mutate(value)}
        busy={configure.isPending} error={configure.error?.message} />}
      {section === "expense" && <ExpenseSheet board={board} data={data} expense={selected} editable={editable}
        onClose={() => setSection(undefined)} onSave={(value) => expense.mutate(value)} onDelete={() => { if (selected) removal.mutate(selected.id); }}
        busy={expense.isPending || removal.isPending} error={(expense.error || removal.error)?.message} />}
    </section>
  );
}
