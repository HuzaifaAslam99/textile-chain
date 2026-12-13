import bcrypt from "bcryptjs";
import { handler } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { Actor } from "@/lib/models";
import { createSession } from "@/lib/auth";
import { AppError } from "@/lib/services";

export const POST = handler(async ({ req }) => {
  const { actorId, password } = await req.json();
  await connectDB();
  const actor = await Actor.findOne({ actorId });
  if (!actor || !(await bcrypt.compare(password || "", actor.passwordHash)))
    throw new AppError("Wrong actor ID or password", 401);
  await createSession(actor);
  return { role: actor.role };
}, { open: true });
