import TrendPageClient from "./TrendPageClient";

export default function TrendPage({
  params,
}: {
  params: { id: string };
}) {
  return <TrendPageClient id={params.id} />;
}
