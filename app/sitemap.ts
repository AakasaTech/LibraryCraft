import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/pricing", "/terms", "/privacy"].map((path) => ({ url: `${env.NEXT_PUBLIC_APP_URL}${path}` }));
}
