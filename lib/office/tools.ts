import "server-only";
import { z } from "zod";
import { type Tool, tool } from "@/lib/assistants/tools";
import { OFFICE } from "./constants";
import { answerRequest, takeRequest } from "./service";

/** Claude's own two: collect what is on its desk, and answer it. Only for the founder who let it in. */
export const OFFICE_TOOLS: Tool[] = [
  tool({
    name: "get_office_request",
    title: "Collect the request from the office",
    description:
      "The request a founder has just left for you in the virtual office of Studex OS, with today's date, the language to answer in and your last exchanges. Call it only when you were started for the office. Do what it asks with the other tools, then call answer_office_request.",
    input: z.object({}),
    run: async (_, me) => ({ data: await takeRequest(me) }),
  }),
  tool({
    name: "answer_office_request",
    title: "Answer the request from the office",
    description:
      "Your answer to the request from get_office_request. The founder reads it in the office, in plain text: no Markdown, a few short sentences. Links to what you saved appear below it by themselves, so leave out addresses and ids. Say that something is saved only when a tool said so, and say it plainly when you couldn't do it. If something you need is missing, ask for it here in one question.",
    input: z.object({
      id: z.string().uuid().describe("The request's id"),
      answer: z.string().trim().min(1).max(OFFICE.maxReply),
    }),
    run: async (v, me) => {
      await answerRequest(v.id, v.answer, me);
      return { data: { delivered: true } };
    },
  }),
];
