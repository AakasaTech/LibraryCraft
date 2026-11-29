import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth/guards";
import { lastShelfCookie, listShelfOptions } from "@/lib/catalogue/shelves";
import { ScanFlow } from "./scan-flow";

export default async function ScanPage({ params, searchParams }: PageProps<"/[workspace]/scan">) {
  const { workspace: slug } = await params;
  const { shelf } = await searchParams;
  const { db } = await requireMember(slug, "EDITOR");
  const shelves = await listShelfOptions(db);
  const target = typeof shelf === "string" ? shelves.find((s) => s.id === shelf) : undefined;
  if (shelf && !target) notFound();
  const lastShelf = (await cookies()).get(lastShelfCookie(slug))?.value;

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{target ? "Scan onto shelf" : "Scan"}</h1>
        {target ? (
          <p className="text-sm text-neutral-600">
            Books you scan move to{" "}
            <Link href={`/${slug}/shelves/${target.id}`} className="font-medium underline">
              {target.label}
            </Link>
            .
          </p>
        ) : (
          <p className="text-sm text-neutral-600">Point the camera at the barcode on the back of the book.</p>
        )}
      </div>
      <ScanFlow
        workspace={slug}
        shelves={shelves}
        target={target}
        defaultShelfId={shelves.some((s) => s.id === lastShelf) ? lastShelf : undefined}
      />
    </section>
  );
}
