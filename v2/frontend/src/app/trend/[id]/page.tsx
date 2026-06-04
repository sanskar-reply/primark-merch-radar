import TrendPageClient from "./TrendPageClient";

export default async function TrendPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TrendPageClient id={id} />;
}
