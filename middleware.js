import { NextResponse } from "next/server";
import { jwtVerify } from "jose";

// First line of protection: signed-out users are sent to /login.
// Pages and API routes still check the session themselves.
export async function middleware(req) {
  const token = req.cookies.get("tc_session")?.value;
  try {
    if (token) {
      await jwtVerify(token, new TextEncoder().encode(process.env.JWT_SECRET || "dev-secret-change-me"));
      return NextResponse.next();
    }
  } catch {}
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/dashboard/:path*", "/batches/:path*", "/actors/:path*", "/account/:path*", "/admin/:path*"] };
