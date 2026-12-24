"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { OFFICE } from "@/lib/office/constants";
import { askClaude } from "@/lib/office/service";
import { reqText } from "@/lib/validation/fields";

export const askClaudeAction = action(
  z.object({ request: reqText(OFFICE.maxText) }),
  async ({ request }, user) => {
    await askClaude(request, user.id);
  },
);
