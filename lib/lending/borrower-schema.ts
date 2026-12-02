import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();

/** A borrower's contact fields, shared by the borrower forms and "new borrower" in the lend form. */
export const borrowerFields = z.object({
  name: z.string().trim().min(1).max(120),
  phone: optionalText(40),
  email: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(z.email().max(200).nullable())
    .nullish(),
  memberCode: optionalText(40),
  notes: optionalText(2000),
});
