import styles from "../../admin.module.css";
import KnowledgeBoard from "./KnowledgeBoard";

export default function StoreGuideBoardPage() {
  return <div className={styles.content}><div className={styles.pageHeading}><h1>AI 안내 정보</h1></div><KnowledgeBoard /></div>;
}
