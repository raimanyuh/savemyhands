import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import RecorderShell from "@/components/poker/RecorderShell";
import { isRazzEnabled, isStudHighEnabled, isStudHiloEnabled, isBadugiEnabled, isDrawmahaEnabled } from "@/lib/poker-features";

export const metadata: Metadata = { title: "New hand" };

export default async function RecordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  return <RecorderShell enableStud={isStudHighEnabled()} enableRazz={isRazzEnabled()} enableStudHilo={isStudHiloEnabled()} enableBadugi={isBadugiEnabled()} enableDrawmaha={isDrawmahaEnabled()} />;
}
