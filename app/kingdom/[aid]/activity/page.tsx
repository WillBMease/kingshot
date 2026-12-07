import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/kingdom/[aid]/activity">) => tabMetadata(params, "activity");

export default function Page({ params, searchParams }: PageProps<"/kingdom/[aid]/activity">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="activity" />;
}
