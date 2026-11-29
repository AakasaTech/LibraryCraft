/** The book fields a Copy can override on top of its shared Edition. */
export type BookFields = {
  title: string;
  subtitle: string | null;
  authors: string[];
  publisher: string | null;
  year: number | null;
};

export type CopyOverrides = { [K in keyof BookFields]: K extends "authors" ? string[] : BookFields[K] | null };

/** The copy's own value where set, otherwise the edition's. */
export function displayBook<E extends Partial<BookFields> & { title: string; authors: string[] }>(
  copy: Partial<CopyOverrides> & { edition: E },
): E {
  const e = copy.edition;
  return {
    ...e,
    title: copy.title ?? e.title,
    subtitle: copy.subtitle ?? e.subtitle,
    authors: copy.authors?.length ? copy.authors : e.authors,
    publisher: copy.publisher ?? e.publisher,
    year: copy.year ?? e.year,
  };
}

/** Only the fields the user changed from the edition, so later catalogue fixes still show through. */
export function overridesFor(edition: BookFields, input: Partial<BookFields>): Partial<CopyOverrides> {
  const out: Partial<CopyOverrides> = {};
  if (input.title && input.title !== edition.title) out.title = input.title;
  if (input.subtitle !== undefined && input.subtitle !== edition.subtitle) out.subtitle = input.subtitle;
  if (input.authors?.length && input.authors.join("\n") !== edition.authors.join("\n")) out.authors = input.authors;
  if (input.publisher !== undefined && input.publisher !== edition.publisher) out.publisher = input.publisher;
  if (input.year !== undefined && input.year !== edition.year) out.year = input.year;
  return out;
}
