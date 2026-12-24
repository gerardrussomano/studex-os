import "server-only";
import { lt } from "drizzle-orm";
import { officeJobs } from "@/db/schema";
import { db } from "@/lib/db";
import { OFFICE } from "./constants";

export const oldest = () => new Date(Date.now() - OFFICE.keepDays * 24 * 60 * 60_000);

/** Chats may name students, so they don't stay. */
export const eraseOldChats = () => db.delete(officeJobs).where(lt(officeJobs.createdAt, oldest()));
