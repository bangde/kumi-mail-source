// Kumi Mail: the top bar while the page loads (kumi-top-bar.tsx), the same
// height and parts, so nothing moves when the page takes over.
import { Bar, Block, Circle } from "@/components/boot-skeleton/kit";
import { cn } from "@/lib/cn";
import "./kumi-shell.css";

export function KumiTopBarSkeleton({ active, search, className }: { active?: string; search: boolean; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("kumi-topbar kumi-topbar-sk", className)}>
      <span className="kumi-brand"><Circle className="w-7 h-7" /><Bar className="h-4" w="5.5rem" /></span>
      <span className="kumi-tabs">
        {["mail", "calendar", "contacts", "files"].map((id) => (
          <span key={id} className="kumi-tab" data-on={active === id ? "" : undefined}><Bar className="h-3" w="3.25rem" /></span>
        ))}
      </span>
      {search ? <span className="kumi-search"><Block className="h-9 w-full rounded-[10px]" /></span> : <span className="flex-1" />}
      <span className="kumi-tools"><Circle className="w-8 h-8" /></span>
    </div>
  );
}
