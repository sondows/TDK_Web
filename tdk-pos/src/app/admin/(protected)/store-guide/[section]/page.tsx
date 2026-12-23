import { notFound, redirect } from "next/navigation";
import { KNOWLEDGE_SECTIONS } from "@/lib/ai-knowledge-board-model";
import styles from "../../../admin.module.css";
import KnowledgeBoard from "../KnowledgeBoard";

export default async function StoreGuidePage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (["store", "food", "guide", "faq"].includes(section)) redirect("/tdkadm/store-guide");
  if (section !== "customer-role" && section !== "staff-role") notFound();
  const { title, purpose } = KNOWLEDGE_SECTIONS[section];
  return <div className={styles.content}><div className={styles.pageHeading}><h1>{title}</h1></div><KnowledgeBoard key={purpose} purpose={purpose}/></div>;
}
