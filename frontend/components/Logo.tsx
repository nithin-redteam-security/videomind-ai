import Link from "next/link";
import { PlaySquare, Sparkles } from "lucide-react";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 group">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/15 border border-blue-400/30 text-cyan-400 transition group-hover:border-cyan-400/60">
        <PlaySquare className="h-5 w-5" />
        <Sparkles className="h-3 w-3 text-blue-400 absolute -top-1 -right-1" />
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-base font-semibold tracking-tight text-white">
          VideoMind <span className="text-cyan-400">AI</span>
        </span>
        <span className="text-[10px] text-slate-400 tracking-wide">
          LOCAL VIDEO INTELLIGENCE
        </span>
      </div>
    </Link>
  );
}
