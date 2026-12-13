import type { ActionsJson } from "@solana/actions";
import { ACTION_HEADERS } from "@/lib/solana";

/** Maps shareable receipt URLs to their Action endpoints so blink clients can unfurl them. */
export function GET() {
  const body: ActionsJson = {
    rules: [
      { pathPattern: "/r/*", apiPath: "/api/actions/receipt/*" },
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ],
  };
  return Response.json(body, { headers: ACTION_HEADERS });
}

export const OPTIONS = GET;
