import { redirect } from "next/navigation";
import { HOME } from "@/lib/config";

export default function Home() {
  redirect(`/${HOME.tag}`);
}
