"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { ASSISTANT_KINDS, type AssistantKind, destinationOf } from "@/lib/assistants/constants";
import { approve, listAssistants, readAuthorizeRequest } from "@/lib/assistants/service";
import { UserError } from "@/lib/errors";
import { bool, optText, reqUuid } from "@/lib/validation/fields";

const NAMES = { claude: "Claude", muse: "Muse" } as const;

/** A founder lets an assistant in: a one-time code goes back to the app that asked. */
export const approveAction = action(
  z.object({
    params: z.record(z.string(), z.string()),
    /** A new assistant of this kind, or the id of one that exists. */
    who: z.union([z.enum(ASSISTANT_KINDS), reqUuid]),
    name: optText(40),
    canWrite: bool,
  }),
  async (v, user) => {
    const asked = await readAuthorizeRequest(v.params);
    if (!asked) throw new UserError("assistants.errors.request");
    const isNew = (ASSISTANT_KINDS as readonly string[]).includes(v.who);
    const kind = v.who as AssistantKind;
    // Claude's own address can only come in as Claude: the list of sub-processors depends on it.
    const { known } = destinationOf(asked.request.redirectUri);
    const actual = isNew ? kind : (await listAssistants()).find((a) => a.id === v.who)?.kind;
    if (known && actual !== known) throw new UserError("common.invalidField", "who");
    const name = kind === "claude" || kind === "muse" ? NAMES[kind] : v.name;
    if (isNew && !name) throw new UserError("common.required", "name");
    const url = await approve(
      asked.request,
      isNew ? { kind, name: name!, canWrite: v.canWrite } : { assistantId: v.who },
      user.id,
    );
    return { data: { url }, message: "assistants.connect.allowed" };
  },
);
