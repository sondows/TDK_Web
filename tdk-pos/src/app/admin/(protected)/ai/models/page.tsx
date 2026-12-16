import { getOwnerSecurityState } from "@/lib/admin-auth";
import OwnerSecurityPrompt from "../../security/OwnerSecurityPrompt";
import styles from "../../../admin.module.css";
import AiModelManagement from "./AiModelManagement";

export default async function AiModelManagementPage() {
  const state = await getOwnerSecurityState();
  if (state !== "AUTHORIZED") return <OwnerSecurityPrompt state={state} />;
  return <div className={styles.content}>
    <div className={styles.pageHeading}><h1>보안 → AI 모델 관리</h1>
      <p className={styles.pageDescription}>등록 정보와 승인 가격 이력을 관리합니다. 실제 호출 가능 상태는 별도 안전 정책의 영향을 받습니다.</p>
    </div>
    <AiModelManagement />
  </div>;
}
