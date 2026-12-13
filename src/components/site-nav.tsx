import Link from "next/link";

export function SiteNav({ active }: { active: "receipt" | "check" }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      className={`rounded-full px-3 py-1 text-sm ${on ? "bg-zinc-200 text-zinc-950" : "border border-zinc-700 text-zinc-400 hover:text-zinc-100"}`}
    >
      {label}
    </Link>
  );
  return (
    <nav className="mb-8 flex flex-wrap gap-2">
      {tab("/", "Your past trades: receipt", active === "receipt")}
      {tab("/check", "Your next trade: predict the cost", active === "check")}
    </nav>
  );
}
