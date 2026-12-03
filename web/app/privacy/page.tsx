import type { Metadata } from "next";
import { APP } from "@travel-board/shared";

export const metadata: Metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-8 px-5 py-12 leading-relaxed">
      <h1 className="text-4xl font-bold tracking-tight">Privacy policy</h1>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Account and trip information</h2>
        <p>
          Outscout stores your account details, profile, travel boards, saved
          places, uploaded images and messages to provide the service. You can
          edit your profile and preferences in Settings.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Who can see your content</h2>
        <p>
          Public boards and your public profile can be viewed by visitors.
          Private boards are visible to their owners and collaborators. Direct
          and group messages are visible to conversation members. People who can
          access a public board chat may see its messages.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Maps, sign-in and email</h2>
        <p>
          When you request your location, your browser asks whether to share it
          with the map. Pins you add to a board are stored with that board.
          Outscout uses service providers for maps, hosting, Google sign-in, and
          transactional email such as password resets and invitations.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">
          Account deletion and questions
        </h2>
        <p>
          You can remove your account and boards you own from Settings. Contact{" "}
          <a className="underline" href={`mailto:${APP.supportEmail}`}>
            {APP.supportEmail}
          </a>{" "}
          for questions or data requests.
        </p>
      </section>
    </main>
  );
}
