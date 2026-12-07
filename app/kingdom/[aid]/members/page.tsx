import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/kingdom/[aid]/members">) => tabMetadata(params, "members");

export default function Page({ params, searchParams }: PageProps<"/kingdom/[aid]/members">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="members" />;
}
