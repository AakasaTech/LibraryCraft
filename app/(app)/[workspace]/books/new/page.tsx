import Link from "next/link";
import { cookies } from "next/headers";
import { requireMember } from "@/lib/auth/guards";
import { lastShelfCookie, listShelfOptions } from "@/lib/catalogue/shelves";
import { AddBookForm } from "./add-book-form";

export default async function NewBookPage({ params }: PageProps<"/[workspace]/books/new">) {
  const { workspace: slug } = await params;
  const { db } = await requireMember(slug, "EDITOR");
  const shelves = await listShelfOptions(db);
  const lastShelf = (await cookies()).get(lastShelfCookie(slug))?.value;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Add a book</h1>
      <AddBookForm workspace={slug} shelves={shelves} defaultShelfId={shelves.some((s) => s.id === lastShelf) ? lastShelf : undefined} />
      <Link href={`/${slug}/books/new/manual`} className="flex h-11 items-center text-sm font-medium underline">
        No ISBN? Enter the book by hand
      </Link>
    </section>
  );
}
