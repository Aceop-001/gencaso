import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/ask", "/check", "/stats", "/news", "/docs", "/legal"].map((p) => ({ url: `${SITE_URL}${p}` }));
}
