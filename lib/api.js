import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getSession } from "./auth.js";
import { AppError } from "./services.js";

// Wraps a route handler: requires login (unless open) and turns errors into JSON.
export function handler(fn, { open = false } = {}) {
  return async (req, ctx) => {
    try {
      const session = await getSession();
      if (!open && !session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
      // One sign-in is shared by all tabs. If another tab has since signed in as a
      // different account, refuse the write rather than record it for that account.
      const tabActor = req.headers.get("x-tab-actor");
      if (!open && tabActor && req.method !== "GET" && tabActor !== session.actorId)
        return NextResponse.json({ error: `This tab is for ${tabActor}, but the browser is now signed in as ${session.actorId} from another tab. Nothing was recorded. Reload the page, or sign in as ${tabActor} again. To use two accounts at once, open the second in a different browser or an incognito window.` }, { status: 409 });
      const params = ctx?.params ? await ctx.params : {};
      const result = await fn({ req, session, params });
      // Any write changes the ledger, so cached page data is dropped (lib/cached.js).
      if (req.method !== "GET") revalidateTag("ledger");
      return NextResponse.json(result);
    } catch (e) {
      if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      const dbDown = /Mongo|querySrv|ECONNREFUSED|ENOTFOUND|ETIMEOUT/.test(`${e.name} ${e.message} ${e.code}`);
      return NextResponse.json(
        { error: dbDown ? "Can't reach the database. Check MONGODB_URI in .env.local and your internet connection." : "Something went wrong on the server. Check the terminal running the app for details." },
        { status: dbDown ? 503 : 500 });
    }
  };
}
