"use client";

import { useEffect, useId, useState } from "react";
import { Check, UserPlus, X } from "lucide-react";
import { MAX_TRIP_MEMBERS } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMe, useUserSearch } from "@/lib/queries";
import type { SearchUser } from "@/lib/types";

export function TripMemberPicker({ selected, onChange, exclude, label = "Travel buddies", limit = MAX_TRIP_MEMBERS }: {
  selected: SearchUser[];
  onChange: (users: SearchUser[]) => void;
  exclude?: ReadonlySet<string>;
  label?: string;
  limit?: number;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const me = useMe();
  const results = useUserSearch(query);
  const people = results.data?.users.filter((user) => user.id !== me.data?.id && !exclude?.has(user.id)) ?? [];
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  return (
    <div className="space-y-2">
      <Label htmlFor={id}><UserPlus className="size-4" aria-hidden /> {label}</Label>
      <Input id={id} type="search" placeholder="Search travelers by name or email" value={search} maxLength={120} onChange={(event) => setSearch(event.target.value)} />
      {selected.length ? (
        <div className="flex flex-wrap gap-1.5" aria-label="Selected travelers">
          {selected.map((user) => (
            <Button key={user.id} type="button" size="sm" variant="secondary" onClick={() => onChange(selected.filter((person) => person.id !== user.id))} aria-label={`Remove ${user.name}`}>
              {user.name}<X aria-hidden />
            </Button>
          ))}
        </div>
      ) : null}
      {search.trim() === query && query.length >= 2 ? (
        <div aria-live="polite" className="max-h-48 overflow-y-auto rounded-md border p-1">
          {results.isFetching ? <p className="p-2 text-sm text-muted-foreground">Finding travelers…</p> : null}
          {results.isError ? <Button type="button" variant="ghost" size="sm" onClick={() => void results.refetch()}>Retry search</Button> : null}
          {results.isSuccess && !people.length ? <p className="p-2 text-sm text-muted-foreground">No matching travelers.</p> : null}
          {people.map((person) => {
            const added = selected.some((user) => user.id === person.id);
            return (
              <Button type="button" variant="ghost" size="sm" key={person.id} className="w-full justify-start" aria-pressed={added} disabled={!added && selected.length >= limit} onClick={() => onChange(added ? selected.filter((user) => user.id !== person.id) : [...selected, person])}>
                {added ? <Check aria-hidden /> : <UserPlus aria-hidden />}
                <span className="min-w-0 truncate">{person.name}{person.email ? ` · ${person.email}` : ''}</span>
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
