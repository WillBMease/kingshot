import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/[tag]/growth">) => tabMetadata(params, "growth");

export default function Page({ params, searchParams }: PageProps<"/[tag]/growth">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="growth" />;
}
