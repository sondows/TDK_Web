import styles from "../../admin.module.css";
import KnowledgeBoard from "./KnowledgeBoard";

export default function StoreGuideBoardPage() {
  return <div className={styles.content}><div className={styles.pageHeading}><h1>매장 안내정보</h1></div><KnowledgeBoard /></div>;
}
