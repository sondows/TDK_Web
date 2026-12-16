import { getOwnerSecurityState } from "@/lib/admin-auth";
import OwnerSecurityPrompt from "../../security/OwnerSecurityPrompt";
import styles from "../../../admin.module.css";
import AiSettingsClient from "./AiSettingsClient";

export default async function AiSettingsPage() {
  const state = await getOwnerSecurityState();
  if (state !== "AUTHORIZED") return <OwnerSecurityPrompt state={state} />;
  return <div className={styles.content}><div className={styles.pageHeading}><h1>보안 → AI 기본 설정</h1>
    <p className={styles.pageDescription}>서비스별 설정을 관리합니다.</p></div><AiSettingsClient /></div>;
}
