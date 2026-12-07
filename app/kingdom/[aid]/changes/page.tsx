import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/kingdom/[aid]/changes">) => tabMetadata(params, "changes");

export default function Page({ params, searchParams }: PageProps<"/kingdom/[aid]/changes">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="changes" />;
}
