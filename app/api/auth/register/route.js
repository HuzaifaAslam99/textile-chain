import bcrypt from "bcryptjs";
import { handler } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { Actor } from "@/lib/models";
import { createSession } from "@/lib/auth";
import { AppError } from "@/lib/services";
import { ROLES } from "@/lib/stages";
import { generateActorKeys } from "@/lib/signing";

export const POST = handler(async ({ req }) => {
  const { actorId, name, password, role } = await req.json();
  if (!/^[A-Za-z0-9_-]{3,30}$/.test(actorId || "")) throw new AppError("Actor ID: 3–30 letters, numbers, - or _");
  if (!name?.trim()) throw new AppError("Name is required");
  if ((password || "").length < 6) throw new AppError("Password must be at least 6 characters");
  if (!ROLES.includes(role)) throw new AppError("Pick a valid role");
  await connectDB();
  if (await Actor.exists({ actorId })) throw new AppError("That actor ID is taken");
  const actor = await Actor.create({ actorId, name: name.trim(), role, passwordHash: await bcrypt.hash(password, 10), ...generateActorKeys() });
  await createSession(actor);
  return { role: actor.role };
}, { open: true });
