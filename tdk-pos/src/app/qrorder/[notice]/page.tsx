import QrNoticeContent from "../QrNoticeContent";

export default async function QrOrderNoticePage({ params }: { params: Promise<{ notice: string }> }) {
  const notice = (await params).notice;
  return <QrNoticeContent notice={notice} />;
}
