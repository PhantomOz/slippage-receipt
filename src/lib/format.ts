export function usd(n: number, digits?: number): string {
  const abs = Math.abs(n);
  const d = digits ?? (abs >= 100 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4);
  const s = abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${n < 0 ? "-" : ""}$${s}`;
}

export function bps(n: number): string {
  return `${n >= 0 ? "" : "-"}${Math.abs(n).toFixed(1)} bps`;
}

export function amount(n: number): string {
  if (n === 0) return "0";
  const abs = Math.abs(n);
  if (abs >= 1e6) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (abs >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return n.toPrecision(4);
}

export function shortAddr(a: string): string {
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}

export function time(unix: number): string {
  return new Date(unix * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}`;
export const geckoPool = (addr: string) => `https://www.geckoterminal.com/solana/pools/${addr}`;
