"use server";

import { action } from "@/lib/action";
import { sendMessage } from "@/lib/send/email";
import { messageInput } from "@/lib/send/schemas";

export const sendMessageAction = action(messageInput, async (v, user) => {
  const { href } = await sendMessage(v, user.id);
  return { redirectTo: href, message: "send.email.sent" };
});
