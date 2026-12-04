import { z } from "zod";

export type FormState = { error?: string; message?: string };
export type FormAction = (
  previous: FormState,
  data: FormData,
) => Promise<FormState>;

export const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());
