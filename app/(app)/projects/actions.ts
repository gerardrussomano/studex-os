"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { APPLICATION_STATUSES, DOCUMENT_STATUSES } from "@/lib/projects/constants";
import {
  applicationSchema,
  documentItemSchema,
  instalmentsSchema,
  projectSchema,
  templateSchema,
} from "@/lib/projects/schemas";
import {
  deleteApplication,
  deleteProject,
  saveApplication,
  saveInstalments,
  saveProject,
  saveProjectNotes,
  saveStudentDocument,
  saveTemplate,
  setApplicationStatus,
  setDocumentStatus,
  toggleDeadline,
} from "@/lib/projects/service";
import { syncReminders } from "@/lib/reminders/service";
import { idInput, optText, reqUuid } from "@/lib/validation/fields";

export const saveProjectAction = action(projectSchema, async (v, user) => ({
  redirectTo: `/projects/${await saveProject(v, user.id)}`,
}));
export const deleteProjectAction = action(idInput, async ({ id }, user) => {
  await deleteProject(id, user.id);
  await syncReminders();
  return { redirectTo: "/projects", message: "common.deleted" };
});
export const saveNotesAction = action(
  z.object({ id: reqUuid, notes: optText(20000) }),
  async (v) => {
    await saveProjectNotes(v.id, v.notes);
  },
);
// Deadlines feed the calendar and its reminders straight away.
export const saveApplicationAction = action(applicationSchema, async (v, user) => {
  await saveApplication(v, user.id);
  await syncReminders();
});
export const setApplicationStatusAction = action(
  z.object({ id: reqUuid, status: z.enum(APPLICATION_STATUSES) }),
  async (v, user) => {
    await setApplicationStatus(v.id, v.status, user.id);
    await syncReminders();
  },
);
export const deleteApplicationAction = action(idInput, async ({ id }, user) => {
  await deleteApplication(id, user.id);
  await syncReminders();
  return { message: "common.deleted" };
});
export const toggleDeadlineAction = action(
  z.object({ id: reqUuid, done: z.boolean() }),
  async (v) => {
    await toggleDeadline(v.id, v.done);
    await syncReminders();
  },
);
export const saveDocumentAction = action(documentItemSchema, async (v) => {
  await saveStudentDocument(v);
  await syncReminders();
});
export const setDocumentStatusAction = action(
  z.object({ id: reqUuid, status: z.enum(DOCUMENT_STATUSES) }),
  async (v) => {
    await setDocumentStatus(v.id, v.status);
  },
);
export const saveInstalmentsAction = action(instalmentsSchema, async (v, user) => {
  await saveInstalments(v.projectId, v.instalments, user.id);
});
export const saveTemplateAction = action(templateSchema, async (v, user) => {
  await saveTemplate(v, user.id);
  return { redirectTo: "/projects/templates" };
});
