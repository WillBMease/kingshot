import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/[tag]/bear">) => tabMetadata(params, "bear");

export default function Page({ params, searchParams }: PageProps<"/[tag]/bear">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="bear" />;
}
