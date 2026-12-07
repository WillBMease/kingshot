import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/[tag]/changes">) => tabMetadata(params, "changes");

export default function Page({ params, searchParams }: PageProps<"/[tag]/changes">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="changes" />;
}
