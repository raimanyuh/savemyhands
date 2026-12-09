import Link from "next/link";
import { BookOpen, GraduationCap } from "lucide-react";

export default function AppSectionTabs({ active }: { active: "hands" | "trainer" }) {
  return <nav aria-label="App sections" className="inline-flex w-fit items-center gap-1 rounded-xl border border-white/10 bg-zinc-950/60 p-1">
    {([
      { id: "hands", href: "/dashboard", label: "Hands", Icon: BookOpen },
      { id: "trainer", href: "/dashboard/trainer", label: "Trainer", Icon: GraduationCap },
    ] as const).map(({ id, href, label, Icon }) => <Link key={id} href={href} aria-current={active === id ? "page" : undefined}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${active === id ? "bg-emerald-400/15 text-emerald-200" : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"}`}>
      <Icon size={16} aria-hidden="true" />{label}
    </Link>)}
  </nav>;
}
