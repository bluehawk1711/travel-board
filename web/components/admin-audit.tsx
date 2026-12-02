"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { authFetch } from "@/lib/api";

type AuditPage = {
  rows: {
    id: string;
    actorId: string;
    targetId: string;
    action: string;
    createdAt: string;
  }[];
  hasNext: boolean;
};
const date = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function AdminAudit() {
  const [page, setPage] = useState(1);
  const audit = useQuery({
    queryKey: ["admin", "audit", page],
    queryFn: ({ signal }) =>
      authFetch<AuditPage>(`/admin/audit?page=${page}`, { signal }),
    retry: false,
    gcTime: 0,
  });
  return (
    <Card className="gap-0 overflow-hidden py-0">
      {audit.isPending ? (
        <p className="p-5 text-sm" role="status">
          Loading audit history…
        </p>
      ) : audit.isError ? (
        <div className="flex flex-wrap items-center gap-3 p-5">
          <p role="alert" className="text-sm">
            Audit history could not load.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void audit.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : audit.data?.rows.length ? (
        <Table aria-label="Admin audit history">
          <TableHeader>
            <TableRow className="border-border bg-secondary [&>*]:px-4">
              {["Action", "Actor ID", "Target ID", "When"].map((field) => (
                <TableHead scope="col" key={field}>
                  {field}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {audit.data.rows.map((row) => {
              const [action, collaborator] = row.action.split(":");
              return (
                <TableRow
                  key={row.id}
                  className="border-border [&>*]:px-4 [&>*]:py-3"
                >
                  <TableCell className="font-semibold capitalize">
                    {action.replaceAll(".", " ")}
                    {collaborator && (
                      <span className="block font-mono text-xs font-normal text-muted-foreground">
                        {collaborator}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {row.actorId}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {row.targetId}
                  </TableCell>
                  <TableCell>
                    <time dateTime={row.createdAt}>
                      {date.format(new Date(row.createdAt))}
                    </time>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <p className="p-5 text-sm text-muted-foreground">
          No admin actions on this page.
        </p>
      )}
      <nav
        aria-label="Audit pages"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3"
      >
        <Button
          variant="outline"
          size="sm"
          disabled={page === 1 || audit.isFetching}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </Button>
        <span className="text-xs text-muted-foreground">Page {page}</span>
        <Button
          variant="outline"
          size="sm"
          disabled={!audit.data?.hasNext || audit.isFetching || page >= 1000}
          onClick={() => setPage(page + 1)}
        >
          Next
        </Button>
      </nav>
    </Card>
  );
}
