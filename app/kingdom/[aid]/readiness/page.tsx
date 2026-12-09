import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/kingdom/[aid]/readiness">) => tabMetadata(params, "readiness");

export default function Page({ params, searchParams }: PageProps<"/kingdom/[aid]/readiness">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="readiness" />;
}
