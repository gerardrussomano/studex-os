"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { contactSchema, moveLeadSchema, noteSchema, organisationSchema } from "@/lib/crm/schemas";
import {
  addActivity,
  deleteActivity,
  deleteContact,
  deleteOrganisation,
  moveLead,
  saveContact,
  saveOrganisation,
} from "@/lib/crm/service";
import { importContacts } from "@/lib/crm/import";
import { idInput } from "@/lib/validation/fields";

export const saveContactAction = action(contactSchema, async (v, user) => ({
  redirectTo: `/contacts/${await saveContact(v, user.id)}`,
}));
export const deleteContactAction = action(idInput, async ({ id }, user) => {
  await deleteContact(id, user.id);
  return { redirectTo: "/contacts", message: "common.deleted" };
});
export const moveLeadAction = action(moveLeadSchema, async (v, user) => {
  const { projectId, created } = await moveLead(v, user.id);
  return projectId
    ? {
        redirectTo: `/projects/${projectId}`,
        message: created ? "crm.wonCreated" : "crm.wonExisting",
      }
    : { message: "crm.moved" };
});
export const saveOrganisationAction = action(organisationSchema, async (v, user) => ({
  redirectTo: `/contacts/organisations/${await saveOrganisation(v, user.id)}`,
}));
export const deleteOrganisationAction = action(idInput, async ({ id }, user) => {
  await deleteOrganisation(id, user.id);
  return { redirectTo: "/contacts/organisations", message: "common.deleted" };
});
export const addActivityAction = action(noteSchema, async (v, user) => {
  await addActivity(v, user.id);
});
export const deleteActivityAction = action(idInput, async ({ id }) => {
  await deleteActivity(id);
  return { message: "common.deleted" };
});
export const importContactsAction = action(
  z.object({ csv: z.string().min(1, "crm.import.noFile").max(2_000_000), dryRun: z.boolean() }),
  async (v, user) => ({ data: await importContacts(v.csv, v.dryRun, user.id) }),
);
