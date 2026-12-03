import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { authReturnPath } from "@/lib/auth-return";
import { UI_MESSAGES } from "@travel-board/shared";

export const metadata: Metadata = {
  title: "Create account",
  description: UI_MESSAGES.AUTH.SIGN_UP_META,
};

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground" role="status">
            Opening registration…
          </p>
        }
      >
        <SignupForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SignupForm({
  searchParams,
}: Pick<PageProps<"/signup">, "searchParams">) {
  const { next } = await searchParams;
  return <AuthForm mode="signup" returnPath={authReturnPath(next)} />;
}
