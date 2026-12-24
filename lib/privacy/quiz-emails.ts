import "server-only";
import { and, like, lt } from "drizzle-orm";
import { emailLog } from "@/db/schema";
import { addMonths, amsterdamToUtc } from "@/lib/dates";
import { db } from "@/lib/db";
import { ENQUIRY_MONTHS } from "./retention";

/** Who took the quiz is only in the record of sent emails, and belongs to no contact. */
export const forgetQuizEmails = (today: string) =>
  db
    .delete(emailLog)
    .where(
      and(
        like(emailLog.templateKey, "quiz.%"),
        lt(emailLog.createdAt, amsterdamToUtc(addMonths(today, -ENQUIRY_MONTHS))),
      ),
    );
