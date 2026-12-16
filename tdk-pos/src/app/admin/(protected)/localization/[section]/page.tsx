import { notFound, redirect } from "next/navigation";

const sections=["menu","store","guide","faq"] as const;
export default async function LocalizationPage({params}:{params:Promise<{section:string}>}) {
  const {section}=await params; if (!(sections as readonly string[]).includes(section)) notFound();
  redirect(section==="menu"?"/tdkadm/information/menu":`/tdkadm/store-guide/${section}`);
}
