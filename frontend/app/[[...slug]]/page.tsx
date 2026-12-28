import Shell from "@/components/Shell";
import { routes } from "@/lib/core";
export function generateStaticParams() {
  return routes.map((id) => ({ slug: id === "home" ? [] : [id] }));
}
export default async function Page({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  return <Shell initial={(await params).slug?.[0] || "home"} />;
}
