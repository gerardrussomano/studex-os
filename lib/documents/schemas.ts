import { z } from "zod";
import { optText, optUuid, reqText, tagList } from "@/lib/validation/fields";

export const folderSchema = z.object({
  id: optUuid,
  place: z.string().regex(/^(contact|organisation|project):[0-9a-f-]{36}$/),
  parentId: optUuid,
  name: reqText(80),
});
export const fileSchema = z.object({
  id: z.string().uuid(),
  name: optText(160),
  folderId: optUuid,
  tags: tagList,
});
