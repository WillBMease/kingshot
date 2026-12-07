import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/[tag]/readiness">) => tabMetadata(params, "readiness");

export default function Page({ params, searchParams }: PageProps<"/[tag]/readiness">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="readiness" />;
}
