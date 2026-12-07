import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/[tag]/members">) => tabMetadata(params, "members");

export default function Page({ params, searchParams }: PageProps<"/[tag]/members">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="members" />;
}
