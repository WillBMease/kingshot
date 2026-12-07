import { AllianceTabPage, tabMetadata } from "@/components/alliance/AllianceTabPage";

export const generateMetadata = ({ params }: PageProps<"/kingdom/[aid]/growth">) => tabMetadata(params, "growth");

export default function Page({ params, searchParams }: PageProps<"/kingdom/[aid]/growth">) {
  return <AllianceTabPage params={params} searchParams={searchParams} tab="growth" />;
}
