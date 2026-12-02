type Borrower = { name: string; phone: string | null; email: string | null; memberCode?: string | null; notes?: string | null };

const input = "h-11 rounded-lg border border-neutral-300 px-3 font-normal";

/** Name / phone / email inputs, shared by the borrower forms and "new borrower" in the lend form. */
export function BorrowerFields({
  defaults,
  prefix = "",
  required = true,
  full = false,
}: {
  defaults?: Borrower;
  /** Field-name prefix, so the lend form can tell a new borrower's fields from its own. */
  prefix?: string;
  required?: boolean;
  /** Also show member code and notes. */
  full?: boolean;
}) {
  return (
    <>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Name
        <input name={`${prefix}name`} required={required} maxLength={120} defaultValue={defaults?.name} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Phone (for WhatsApp, with country code)
        <input
          name={`${prefix}phone`}
          type="tel"
          inputMode="tel"
          maxLength={40}
          placeholder="+94 77 123 4567"
          defaultValue={defaults?.phone ?? ""}
          className={input}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Email
        <input name={`${prefix}email`} type="email" maxLength={200} defaultValue={defaults?.email ?? ""} className={input} />
      </label>
      {full && (
        <>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Member code (optional)
            <input name="memberCode" maxLength={40} defaultValue={defaults?.memberCode ?? ""} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Notes
            <textarea name="notes" maxLength={2000} rows={2} defaultValue={defaults?.notes ?? ""} className="rounded-lg border border-neutral-300 p-3 font-normal" />
          </label>
        </>
      )}
    </>
  );
}

export const BORROWER_ERRORS: Record<string, string> = {
  invalid: "Please check the borrower's details. A name is required, and the email must be a valid address.",
  "member-code": "Another borrower already has that member code.",
  failed: "We couldn't save the borrower. Please try again.",
};
