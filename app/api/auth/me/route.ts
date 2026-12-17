import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { ENFORCE, isAdmin } from "@/lib/guard";

export const runtime = "nodejs";

export async function GET() {
  const s = await getSession();
  return NextResponse.json({ user: s ? { ...s, isAdmin: isAdmin(s.email), guard: ENFORCE } : null });
}
