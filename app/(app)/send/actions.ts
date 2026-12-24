"use server";

import { action } from "@/lib/action";
import { bookInput, cancelInput, moveInput } from "@/lib/calls/schemas";
import { bookCall, cancelCall, moveCall } from "@/lib/calls/service";
import { sendMessage } from "@/lib/send/email";
import { messageInput } from "@/lib/send/schemas";

export const sendMessageAction = action(messageInput, async (v, user) => {
  const { href } = await sendMessage(v, user.id);
  return { redirectTo: href, message: "send.email.sent" };
});

export const bookCallAction = action(bookInput, async (v, user) => ({
  redirectTo: `/send/calls/${await bookCall(v, user.id)}`,
  message: "calls.booked",
}));
export const moveCallAction = action(moveInput, async (v, user) => {
  await moveCall(v, user.id);
  return { message: "calls.moved" };
});
export const cancelCallAction = action(cancelInput, async (v, user) => {
  await cancelCall(v, user.id);
  return { message: "calls.cancelled" };
});
