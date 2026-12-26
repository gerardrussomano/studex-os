import "server-only";
import { cache } from "react";
import { readLink } from "./links";

/** One look-up per request, for the page and its title. */
export const publicLink = cache((token: string) => readLink(token));
