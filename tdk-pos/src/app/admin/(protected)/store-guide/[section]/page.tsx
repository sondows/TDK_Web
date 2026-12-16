import { notFound, redirect } from "next/navigation";

const sections = { store: ["STORE", "매장 정보"], food: ["FOOD", "음식 안내"], guide: ["GUIDE", "이용 안내"], faq: ["FAQ", "자주 묻는 질문"] } as const;
export default async function StoreGuidePage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!Object.hasOwn(sections, section)) notFound();
  redirect("/tdkadm/store-guide");
}
