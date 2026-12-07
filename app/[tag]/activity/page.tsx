import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/[tag]/activity">) => tabMetadata(params, "activity");

export default function Page({ params, searchParams }: PageProps<"/[tag]/activity">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="activity" />;
}
