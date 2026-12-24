"use server";

import { after } from "next/server";
import { z } from "zod";
import { action } from "@/lib/action";
import { OFFICE } from "@/lib/office/constants";
import { askClaude, runJob } from "@/lib/office/service";
import { reqText } from "@/lib/validation/fields";

/** Claude starts at once and goes on after the answer, up to the home page's maxDuration. */
export const askClaudeAction = action(
  z.object({ request: reqText(OFFICE.maxText) }),
  async ({ request }, user) => {
    const id = await askClaude(request, user.id);
    after(() => runJob(id, user));
  },
);
