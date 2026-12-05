export default function BoardLoading() {
  return (
    <main role="status" className="mx-auto w-full max-w-[87rem] flex-1 space-y-4 px-3 py-5 sm:px-6">
      <span className="sr-only">Opening the travel workspace</span>
      <div className="h-7 w-28 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
      <div className="flex min-h-64 flex-col justify-end gap-3 rounded-[1.6rem] bg-muted p-6">
        <div className="h-4 w-32 animate-pulse rounded-md bg-card motion-reduce:animate-none" />
        <div className="h-10 w-2/3 max-w-md animate-pulse rounded-lg bg-card motion-reduce:animate-none" />
        <div className="h-4 w-1/2 max-w-52 animate-pulse rounded-md bg-card motion-reduce:animate-none" />
      </div>
      <div className="h-10 max-w-96 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
      <div className="h-44 animate-pulse rounded-2xl border bg-card motion-reduce:animate-none" />
    </main>
  );
}
