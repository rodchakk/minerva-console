import { Rubik } from "next/font/google";
import { CreateCommunityForm } from "@/features/entry/communities/CreateCommunityForm";
import { OnboardingGuideTrigger } from "@/features/entry/communities/OnboardingGuideTrigger";
import { cn } from "@/lib/supabase/utils";

const rubik = Rubik({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export default function NewCommunityPage() {
  return (
    <div
      className={cn(
        rubik.className,
        "relative -mx-4 -my-4 min-h-[calc(100vh-4rem)] space-y-4 bg-[#2E2936] px-4 py-5 text-[#E7E5EA] lg:-mx-6 lg:-my-5 lg:px-6 lg:py-5 2xl:-mx-7 2xl:px-7",
      )}
    >
      <section className="flex flex-col gap-5 pt-1 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 max-w-3xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#BEB4FF]">
            ENTRY · COMMUNITY ONBOARDING
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-white lg:text-[2.05rem]">
            Create community
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#A9A3B2]">
            Configure a new ENTRY community with its core details, operational
            features and directory setup.
          </p>
        </div>

        <OnboardingGuideTrigger />
      </section>

      <CreateCommunityForm />
    </div>
  );
}
