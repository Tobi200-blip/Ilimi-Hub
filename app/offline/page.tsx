import { Wordmark } from "@/components/Logo";
import { BRAND_NAME } from "@/lib/brand";

export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <Wordmark className="text-4xl" />
      <h1 className="text-2xl font-semibold tracking-tight">You&apos;re offline</h1>
      <p className="text-sm text-neutral-600">
        {BRAND_NAME} needs an internet connection to show your school&apos;s latest information. Check your data or Wi-Fi
        and try again.
      </p>
    </main>
  );
}
