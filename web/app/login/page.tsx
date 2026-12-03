import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { authReturnPath } from "@/lib/auth-return";
import { UI_MESSAGES } from "@travel-board/shared";

export const metadata: Metadata = {
  title: "Sign in",
  description: UI_MESSAGES.AUTH.SIGN_IN_META,
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground" role="status">
            Opening sign in…
          </p>
        }
      >
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginForm({
  searchParams,
}: Pick<PageProps<"/login">, "searchParams">) {
  const { next } = await searchParams;
  return <AuthForm mode="login" returnPath={authReturnPath(next)} />;
}
