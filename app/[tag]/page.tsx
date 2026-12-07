import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/[tag]">) => tabMetadata(params, "overview");

export default function Page({ params, searchParams }: PageProps<"/[tag]">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="overview" />;
}
