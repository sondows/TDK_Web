import { notFound, redirect } from "next/navigation";

const sections=["store","guide","faq"] as const;
export default async function InformationPage({params}:{params:Promise<{section:string}>}) {
  const {section}=await params; if(!(sections as readonly string[]).includes(section))notFound();
  redirect(`/tdkadm/store-guide/${section}`);
}
