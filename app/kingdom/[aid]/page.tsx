import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/kingdom/[aid]">) => tabMetadata(params, "overview");

export default function Page({ params, searchParams }: PageProps<"/kingdom/[aid]">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="overview" />;
}
