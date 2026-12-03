import type { Metadata } from "next";
import { APP } from "@travel-board/shared";

export const metadata: Metadata = { title: "Terms of service" };

export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-8 px-5 py-12 leading-relaxed">
      <h1 className="text-4xl font-bold tracking-tight">Terms of service</h1>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Using Outscout</h2>
        <p>
          Outscout lets you discover, plan and share trips. Keep your login
          secure, and use the service only if you agree to these terms.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Content and conduct</h2>
        <p>
          Share only content you have permission to use. You keep ownership of
          your content and give Outscout permission to store, display and sync
          it according to how you use the service. Outscout may remove content
          or restrict accounts that infringe rights, harass others, mislead
          people or send spam.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Travel information</h2>
        <p>
          Boards, place details and maps help you plan. Verify current opening
          hours, access, reservations and directions with the place or provider
          before travelling.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Closing your account</h2>
        <p>
          Use Settings to delete your account. For help or questions about these
          terms, email{" "}
          <a className="underline" href={`mailto:${APP.supportEmail}`}>
            {APP.supportEmail}
          </a>
          .
        </p>
      </section>
    </main>
  );
}
