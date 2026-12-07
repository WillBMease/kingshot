import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/[tag]/participation">) => tabMetadata(params, "participation");

export default function Page({ params, searchParams }: PageProps<"/[tag]/participation">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="participation" />;
}
